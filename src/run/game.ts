import type * as THREE from 'three';
import { MotionParticles } from '../rendering/particles';
import { lavaHeight, type EndlessResult, type EndlessTheme, type RunMode } from './modes';
import { EndlessStream } from './endless_stream';
import type { GameAudio } from './audio';
import type { KeyboardInput } from '../player/input';
import type { KeyBindings } from '../player/keybindings';
import { TICK_SECONDS } from '../player/tuning';
import { FollowCamera } from '../rendering/follow_camera';
import { LevelView, type LevelAssets } from '../rendering/level_view';
import { PlayerView } from '../rendering/player_view';
import { ControlsPanel } from '../ui/controls_panel';
import type { GameMetrics } from '../ui/debug_hud';
import { climbProgress, HeightBar } from '../ui/height_bar';
import { formatDelta, formatTime, Hud } from '../ui/hud';
import { PauseMenu, type PauseActions } from '../ui/pause_menu';
import { BlockType } from '../world/block_types';
import {
  ghostPose,
  GhostRecorder,
  stepsToMilliseconds,
  ticksAtHeight,
  type Ghost,
} from './ghost';
import type { GhostStorage } from './ghost_storage';
import type { Level, LevelLoader } from './level_loader';
import { LevelSession, type LevelEvent } from './level_session';
import { RunTracker } from './run_tracker';
import { nextSeed, randomSeed } from './seeds';
import type { RunStorage } from './storage';

/** Longest stall that is simulated afterwards; beyond it the game just loses time. */
const MAX_FRAME_SECONDS = 0.25;
/** Entries in the pause menu's list of fastest times. */
const FASTEST_SHOWN = 10;

type State = 'loading' | 'countdown' | 'playing' | 'waiting' | 'paused' | 'failed' | 'complete';

interface PreparedLevel {
  level: Level;
  view: LevelView;
}

interface ActiveLevel extends PreparedLevel {
  session: LevelSession;
}

/** One try at the active level, from a spawn to the next. */
interface Attempt {
  recorder: GhostRecorder;
  /** The best earlier run, raced during this attempt. */
  rival: Ghost | null;
  deltaMilliseconds: number | null;
  startY: number;
  exitY: number;
}

export interface GameDependencies {
  scene: THREE.Scene;
  assets: LevelAssets;
  playerAtlas?:THREE.Texture;
  loader: LevelLoader;
  input: KeyboardInput;
  bindings: KeyBindings;
  storage: RunStorage;
  ghosts: GhostStorage;
  uiRoot: HTMLElement;
  mode: RunMode;
  theme?:EndlessTheme;
  audio: GameAudio;
  onExit(): void;
  onComplete(milliseconds: number, seed: number): void;
  onEndlessComplete?(result:EndlessResult):void;
}

/** Drives the run: fixed-step simulation, level transitions and menus. */
export class Game {
  private readonly tracker = new RunTracker();
  private readonly camera = new FollowCamera();
  private readonly playerView:PlayerView;
  private readonly ghostView:PlayerView;
  private presentationTime=0;
  private readonly hud: Hud;
  private readonly particles: MotionParticles;
  get seed(): number | null { return this.active?.level.seed ?? null; }
  get loading(): boolean { return this.state === 'loading'; }
  get ready(): boolean { return !this.loading && this.state !== 'failed' && this.active !== null; }
  get altitude():number{return Math.max(0,this.active?.session.player.y??0);}
  get stageOffset():number{return 0;}
  get sectionIndices():number[]{return this.stream?.indices??[0];}
  get theme():EndlessTheme{return this.dependencies.theme??'classic';}
  get lavaLevel():number{return lavaHeight(this.lavaTicks*TICK_SECONDS*1000);}
  get runSeconds():number{return this.tracker.runMilliseconds/1000;}
  get highest():number{return Math.floor(this.endlessPeak);}
  private stream:EndlessStream|null=null;
  private endlessPeak=0;
  /** The clock starts on GO, but standing at spawn alone is not a height attempt. */
  private heightAttemptStarted=false;
  private bestAtStart=0;
  private lavaTicks=0;
  private readonly heightBar: HeightBar;
  private readonly menu: PauseMenu;
  private state: State = 'loading';
  private attempt: Attempt | null = null;
  private resumeState: 'countdown' | 'playing' | 'waiting' = 'playing';
  private countdownRemaining = 0;
  private goRemaining = 0;
  private timerCenterRemaining = 0;
  private active: ActiveLevel | null = null;
  /** Seeded towers: the next tower, built ahead so the exit can swap it in. */
  private upcoming: PreparedLevel | null = null;
  /** First level of the run, kept so restarting is immediate. */
  private firstLevel: Level | null = null;
  /** Increases whenever a run is replaced, so late loads are ignored. */
  private generation = 0;
  private lastTime: number | null = null;
  private accumulator = 0;
  private previous = { x: 0, y: 0 };
  private message = '';
  /** When true, reaching the exit replays the current seed. */
  private looping = false;
  private swapMs: number | null = null;
  /** Time the latest frame spent running simulation steps. */
  simulationMs = 0;

  constructor(private readonly dependencies: GameDependencies) {
    this.playerView=new PlayerView(false,dependencies.playerAtlas);
    this.ghostView=new PlayerView(true,dependencies.playerAtlas);
    this.particles = new MotionParticles(dependencies.scene);
    this.hud = new Hud(dependencies.uiRoot, dependencies.bindings);
    this.heightBar = new HeightBar(dependencies.uiRoot);
    this.hud.setVisible(false);
    this.heightBar.setVisible(false);
    const menuActions: PauseActions = {
      resume: () => this.resume(),
      exit: () => dependencies.onExit(),
      resetLevel: () => {
        this.resume();
        this.resetLevel('Level reset');
      },
      restartRun: () => this.restartRun(),
      newSeed: () => this.startRun(randomSeed()),
      playSeed: (seed) => this.startRun(seed),
      toggleLoop: () => this.toggleLoop(),
      toggleAutoAdvance: () => this.toggleAutoAdvance(),
      toggleGhost: () => this.toggleGhost(),
      saveSeed: (seed) => {
        const stored = this.dependencies.storage.saveSeed(seed);
        this.message = stored
          ? `Saved seed ${seed}.`
          : `Seed ${seed} is kept until you close the page; browser storage is unavailable.`;
        this.showMenu();
      },
      removeSeed: (seed) => {
        this.dependencies.storage.removeSeed(seed);
        this.message = `Removed seed ${seed}.`;
        this.showMenu();
      },
    };
    const controls = new ControlsPanel(dependencies.bindings, dependencies.input);
    this.menu = new PauseMenu(
      dependencies.uiRoot,
      menuActions,
      dependencies.bindings,
      controls
    );
    dependencies.scene.add(this.playerView.group, this.ghostView.group);
    this.playerView.group.visible = false;
    this.ghostView.group.visible = false;
  }

  startRun(seed: number): void {
    this.dependencies.audio.stopFanfare();
    const generation = this.discardUpcoming();
    if(this.stream)this.disposeLevel();
    this.menu.hide();
    this.blurMenu();
    this.dependencies.input.clear();
    this.state = 'loading';
    this.countdownRemaining = 0;
    this.goRemaining = 0;
    this.timerCenterRemaining = 0;
    this.hud.setVisible(false);
    this.heightBar.setVisible(false);
    this.dependencies.loader.load(seed).then(
      (level) => {
        if (generation !== this.generation) return;
        this.beginRun(level);
        if (level.seed !== seed) {
          this.hud.toast(`Seed ${seed} has no route; playing ${level.seed}`);
        }
      },
      (error: unknown) => this.fail(generation, error)
    );
  }

  pause(): void {
    if (this.state !== 'playing' && this.state !== 'waiting' && this.state !== 'countdown') return;
    this.resumeState = this.state;
    this.state = 'paused';
    this.tracker.pause();
    this.dependencies.input.clear();
    this.message = '';
    this.showMenu();
  }

  /** Call once per rendered frame with a monotonic time in seconds. */
  frame(time: number, camera: THREE.PerspectiveCamera): void {
    const elapsed = this.lastTime === null ? 0 : time - this.lastTime;
    this.lastTime = time;
    const { input } = this.dependencies;

    // Escape steps back from the controls screen before it closes the menu.
    if (input.takePress('Escape') && !this.menu.back()) {
      if (this.state === 'paused') this.resume();
      else this.pause();
    }
    if (input.takeAction('reset') && this.state === 'playing') this.resetLevel('Level reset');
    if (input.takeAction('loop')) this.toggleLoop();
    if (input.takeAction('ghost')) this.toggleGhost();
    if (input.takeAction('zoomOut')) { this.camera.zoomOut(); this.hud.toast(`Zoom: ${this.camera.zoomLabel}`); }
    if (input.takeAction('zoomIn')) { this.camera.zoomIn(); this.hud.toast(`Zoom: ${this.camera.zoomLabel}`); }

    // Mesh the next tower a piece at a time so the exit only has to swap it in.
    if (this.upcoming && !this.upcoming.view.ready) this.upcoming.view.buildStep();
    if (this.state === 'waiting' && this.upcoming?.view.ready && !this.stream) this.advance();

    if(this.stream && (this.state==='playing'||this.state==='waiting')){
      this.stream.update(this.endlessPeak);
      if(this.state==='waiting'&&!this.stream.mustWait(this.altitude))this.state='playing';
    }

    const startedAt = performance.now();
    let justStarted = false;
    if (this.state === 'countdown') {
      this.countdownRemaining = Math.max(0, this.countdownRemaining - Math.max(0, Math.min(elapsed, MAX_FRAME_SECONDS)));
      if (this.countdownRemaining < 1e-6) this.countdownRemaining = 0;
      if (this.countdownRemaining === 0) {
        this.state = 'playing';
        this.goRemaining = .7;
        this.timerCenterRemaining = 1.1;
        this.accumulator = 0;
        input.clear();
        this.tracker.start();
        justStarted = true;
      }
    }
    if (this.state === 'playing' && !justStarted) {
      this.goRemaining = Math.max(0, this.goRemaining - Math.max(0, elapsed));
      this.timerCenterRemaining = Math.max(0, this.timerCenterRemaining - Math.max(0, elapsed));
      this.simulate(Math.min(elapsed, MAX_FRAME_SECONDS));
    }
    this.simulationMs = performance.now() - startedAt;
    this.hud.setVisible(this.ready);
    this.heightBar.setVisible(this.ready);
    if (this.ready) this.draw(camera, elapsed);
  }

  /** Level sizes and preparation timings for the performance panel. */
  metrics(): GameMetrics {
    const active = this.active;
    const mesh = (this.stream?.viewAt(this.altitude)??active?.view)?.stats;
    const pending = (this.stream?.preparingView ?? this.upcoming?.view)?.stats;
    return {
      level:
        active && mesh
          ? {
              width: active.level.stage.width,
              height: active.level.stage.height,
              depth: active.level.stage.depth,
              mapBytes: active.level.stage.voxels.byteLength,
              generationMs: active.level.generationMs,
              meshBytes: mesh.meshBytes,
              meshBuildMs: mesh.buildMs,
              worstMeshStepMs: mesh.worstStepMs,
            }
          : null,
      next:
        this.state === 'failed'
          ? 'failed'
          : !pending
            ? 'generating'
            : pending.stepsDone < pending.steps
              ? `mesh ${pending.stepsDone}/${pending.steps}`
              : 'ready',
      swapMs: this.swapMs,
    };
  }

  dispose(): void {
    this.discardUpcoming();
    this.disposeLevel();
    this.particles.dispose();
    this.playerView.dispose();
    this.ghostView.dispose();
    this.heightBar.dispose();
    this.hud.dispose();
    this.menu.dispose();
    this.dependencies.loader.dispose();
  }

  private simulate(seconds: number): void {
    const { input } = this.dependencies;
    this.accumulator += seconds;

    while (this.accumulator >= TICK_SECONDS && this.state === 'playing' && this.active) {
      this.accumulator -= TICK_SECONDS;
      if(this.stream?.mustWait(this.altitude)){this.state='waiting';this.accumulator=0;break;}
      const tickInput = input.takeTick();
      if (tickInput.move !== 0 || tickInput.climb !== 0 || tickInput.jumpPressed) {
        if (!this.tracker.started) this.tracker.start();
        this.heightAttemptStarted=true;
      }
      const { session } = this.active;
      this.previous = { x: session.player.x, y: session.player.y };
      const before = { ...session.player };
      const events = session.tick(tickInput);
      const effect = this.particles.tick(before, session.player, this.active.level.stage.width, TICK_SECONDS);
      if (effect === 'land') this.dependencies.audio.cue('land');
      if (effect === 'jump' || effect === 'wall') this.dependencies.audio.cue('jump');
      this.tracker.tick();
      if(this.stream){
        if(this.theme==='lava')this.lavaTicks+=1;
        if(this.heightAttemptStarted){
          this.endlessPeak=Math.max(this.endlessPeak,session.player.y);
          this.dependencies.storage.recordHeight(this.theme,this.endlessPeak,this.tracker.startSeed);
        }
        if(this.theme==='lava' && session.player.y<=this.lavaLevel+.08){this.finishEndless('Caught by lava');continue;}
        if(this.stream.lowest>0 && session.player.y<this.stream.lowest-.25){this.finishEndless('Fell too far');continue;}
      }else this.record(session);
      for (const event of events) this.handle(event);
    }
  }

  /** Records a timed step and compares it with the ghost when the player gets higher. */
  private record({ player }: LevelSession): void {
    const attempt = this.attempt;
    if (!attempt || !this.tracker.started) return;
    const { recorder, rival } = attempt;
    const higher = recorder.record(player.x, player.y, player.grounded || player.climbing);
    if (higher && rival) {
      attempt.deltaMilliseconds = stepsToMilliseconds(
        recorder.ticks - ticksAtHeight(rival, player.y)
      );
    }
  }

  private handle(event: LevelEvent): void {
    switch (event.type) {
      case 'crumble':
        if (this.active) this.particles.crumble(event.cx, event.cy, this.active.level.stage.width);
        break;
      case 'chest':
        this.hud.toast(
          event.loot === 'shield' ? 'Shield collected' : `${event.loot} boost collected`
        );
        break;
      case 'chestFull':
        this.hud.toast(
          event.loot === 'shield' ? 'Already shielded' : this.slotsFullMessage()
        );
        break;
      case 'boost':
        this.dependencies.audio.cue('boost');
        this.hud.toast(`${event.kind} boost!`);
        break;
      case 'boostRejected':
        this.hud.toast('Cannot use that now');
        break;
      case 'shieldBroken':
        this.hud.toast('Shield broke — briefly invincible');
        break;
      case 'death':
        if(this.stream){this.finishEndless('Hit a hazard');break;}
        this.dependencies.audio.fanfare('failure');
        this.resetLevel('Spiked! Level reset');
        break;
      case 'complete':
        if(!this.stream)this.completeLevel();
        break;
    }
  }

  private slotsFullMessage(): string {
    const { bindings } = this.dependencies;
    return `Boost slots full — use ${bindings.short('boost1')} or ${bindings.short('boost2')}`;
  }

  private completeLevel(): void {
    const result = this.tracker.completeLevel();
    const { isBest, isOverall, stored } = this.dependencies.storage.recordTime(result);
    const award = isOverall ? ' · New all-time best!' : isBest ? ' · New seed best!' : '';
    let versus = '';
    if (this.active && this.attempt) {
      const { recorder, rival } = this.attempt;
      if (rival && this.dependencies.storage.ghostEnabled) {
        const delta = result.milliseconds - stepsToMilliseconds(rival.ticks);
        versus = ` (${formatDelta(delta)} vs ghost)`;
      }
      const { x, y } = this.active.session.player;
      const run = recorder.finish(x, y);
      // Paused attempts never become the ghost, like all-time bests.
      if (run && !result.paused) this.dependencies.ghosts.offer(result.seed, run);
    }
    const notes = `${versus}${award}${stored ? '' : ' (not saved)'}`;
    const summary = `Level ${this.tracker.level}: ${formatTime(result.milliseconds)}${notes}`;

    this.dependencies.audio.fanfare(isBest ? 'record' : 'success');
    if (this.looping) {
      // The same level restarts in place, so there is nothing to load.
      this.resetLevel(summary);
      return;
    }
    if (this.dependencies.storage.autoAdvance) {
      this.hud.toast(summary);
      if (this.upcoming?.view.ready) this.advance();
      else this.state = 'waiting';
      return;
    }
    this.state='complete';
    this.discardUpcoming();
    queueMicrotask(()=>this.dependencies.onComplete(result.milliseconds,result.seed));
  }

  private advance(): void {
    const next = this.upcoming;
    if (!next?.view.ready) return;
    const startedAt = performance.now();
    this.upcoming = null;
    this.tracker.beginNextLevel(next.level.seed);
    this.install(next);
    this.state = 'playing';
    this.prepareNext();
    this.swapMs = performance.now() - startedAt;
  }

  private prepareNext(): void {
    if (this.stream || !this.dependencies.storage.autoAdvance) return;
    const generation = this.generation;
    this.dependencies.loader.load(nextSeed(this.tracker.seed)).then(
      (level) => {
        if (generation !== this.generation) return;
        // Read its ghost now, so reaching the exit does not wait on storage.
        this.dependencies.ghosts.load(level.seed);
        this.upcoming = { level, view: new LevelView(level.stage, this.dependencies.assets) };
      },
      (error: unknown) => this.fail(generation, error)
    );
  }

  private finishEndless(reason:string):void {
    if(this.state==='complete')return;
    this.state='complete';
    const height=Math.floor(this.endlessPeak);
    const best=this.dependencies.storage.bestHeight(this.theme);
    const newBest=best>this.bestAtStart&&height===best;
    this.dependencies.audio.fanfare(newBest?'record':'failure');
    const result:EndlessResult={theme:this.theme,seed:this.tracker.startSeed,height,best,newBest,reason};
    queueMicrotask(()=>{
      if(this.dependencies.onEndlessComplete)this.dependencies.onEndlessComplete(result);
      else this.dependencies.onComplete(this.tracker.runMilliseconds,this.tracker.startSeed);
    });
  }

  private disposeLevel():void{
    if(this.stream){this.stream.dispose();this.stream=null;}
    else this.active?.view.dispose();
    this.active=null;
  }

  private beginRun(level: Level): void {
    this.firstLevel = level;
    this.heightAttemptStarted=false;
    this.tracker.startRun(level.seed);
    if(this.dependencies.mode==='endless'){
      this.disposeLevel();
      const generation=this.generation;
      this.stream=new EndlessStream(level,this.theme,this.dependencies.loader,this.dependencies.assets,this.dependencies.scene,
        error=>this.fail(generation,error));
      const {first,world}=this.stream;
      const session=new LevelSession(first.level.seed,first.level.stage,world,
        player=>this.stream?.hit(player.x,player.y,this.runSeconds)??false);
      this.active={level:first.level,view:first.view,session};
      this.endlessPeak=session.player.y;this.lavaTicks=0;
      this.bestAtStart=this.dependencies.storage.bestHeight(this.theme);
      this.attempt=null;this.particles.clear();this.playerView.reset();this.ghostView.group.visible=false;
      this.previous={x:session.player.x,y:session.player.y};this.camera.snap();this.playerView.group.visible=true;
    }else{
      const view=new LevelView(level.stage,this.dependencies.assets);view.finish();
      this.install({level,view});
      this.prepareNext();
    }
    this.dependencies.input.clear();
    this.accumulator=0;
    this.countdownRemaining=3;
    this.goRemaining=0;
    this.timerCenterRemaining=0;
    this.state='countdown';
  }

  private restartRun(): void {
    this.dependencies.audio.stopFanfare();
    const first = this.firstLevel;
    if (!first) {
      this.startRun(this.tracker.startSeed);
      return;
    }
    this.discardUpcoming();
    this.menu.hide();
    this.blurMenu();
    this.beginRun(first);
  }

  private install(prepared: PreparedLevel): void {
    this.particles.clear();
    this.playerView.reset();this.ghostView.reset();
    this.active?.view.dispose();
    const session = new LevelSession(prepared.level.seed, prepared.level.stage);
    this.active = { ...prepared, session };
    this.dependencies.scene.add(prepared.view.group);
    this.playerView.group.visible = true;
    this.previous = { x: session.player.x, y: session.player.y };
    this.camera.snap();
    this.startAttempt();
  }

  /** Begins recording at the spawn, racing the seed's current ghost. */
  private startAttempt(): void {
    if (!this.active) return;
    const { level, session } = this.active;
    const { x, y } = session.player;
    const exit = level.stage.entities.find((entity) => entity.type === BlockType.PORTAL_EXIT);
    this.attempt = {
      recorder: new GhostRecorder(x, y),
      rival: this.dependencies.ghosts.load(level.seed),
      deltaMilliseconds: null,
      startY: y,
      exitY: exit?.y ?? level.stage.height,
    };
  }

  private discardUpcoming():number {
    this.upcoming?.view.dispose();
    this.upcoming = null;
    this.generation+=1;
    return this.generation;
  }

  private toggleLoop(): void {
    if(this.stream){this.hud.toast('Endless has no summit to loop');return;}
    this.looping = !this.looping;
    this.hud.toast(this.looping ? 'Looping this seed' : 'Loop off');
    if (this.state === 'paused' || this.state === 'failed') this.showMenu();
  }

  private toggleAutoAdvance(): void {
    const enabled = !this.dependencies.storage.autoAdvance;
    this.dependencies.storage.setAutoAdvance(enabled);
    if (enabled) {
      if (!this.upcoming) this.prepareNext();
    } else if (this.state !== 'loading') {
      this.discardUpcoming();
    }
    this.hud.toast(enabled ? 'Instant next tower on' : 'Instant next tower off');
    if (this.state === 'paused' || this.state === 'failed') this.showMenu();
  }

  private toggleGhost(): void {
    if(this.stream){this.hud.toast('Ghosts are available in seeded towers');return;}
    const enabled = !this.dependencies.storage.ghostEnabled;
    this.dependencies.storage.setGhostEnabled(enabled);
    this.hud.toast(
      !enabled
        ? 'Ghost off'
        : this.attempt?.rival
          ? 'Ghost on'
          : 'Ghost on — finish without pausing to record one'
    );
    if (this.state === 'paused' || this.state === 'failed') this.showMenu();
  }

  private resetLevel(message: string): void {
    if (!this.active) return;
    if(this.stream){this.restartRun();return;}
    this.particles.clear();
    this.playerView.reset();this.ghostView.reset();
    this.active.session.reset();
    this.tracker.resetLevel();
    this.startAttempt();
    const { x, y } = this.active.session.player;
    this.previous = { x, y };
    this.camera.snap();
    this.hud.toast(message);
  }

  private resume(): void {
    if (this.state !== 'paused') return;
    this.state = this.resumeState;
    this.menu.hide();
    this.blurMenu();
    this.dependencies.input.clear();
    this.accumulator = 0;
  }

  private fail(generation: number, error: unknown): void {
    if (generation !== this.generation) return;
    console.error(error);
    this.state = 'failed';
    this.message = error instanceof Error ? error.message : 'The level could not be loaded.';
    this.showMenu();
  }

  /** Returns keyboard focus to the game after a menu button was used. */
  private blurMenu(): void {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  private showMenu(): void {
    const { storage } = this.dependencies;
    this.menu.show({
      seed: this.tracker.seed,
      startSeed: this.tracker.startSeed,
      previousSeed: this.tracker.previousSeed,
      canResume: this.state === 'paused',
      looping: this.looping,
      autoAdvance: storage.autoAdvance,
      endless:this.dependencies.mode==='endless',
      ...(this.stream?{heightScore:this.highest,topScore:storage.bestHeight(this.theme)}:{}),
      ghost: storage.ghostEnabled,
      message: this.message,
      saved: storage.savedSeeds.map((seed) => ({ seed, best: storage.bestTimes(seed) })),
      fastest: storage.fastest(FASTEST_SHOWN),
    });
  }

  private draw(camera: THREE.PerspectiveCamera, elapsed: number): void {
    if (this.state === 'playing') this.particles.update(elapsed);
    const active = this.active;
    if (!active) {
      this.camera.update(camera, 0, 0, 1, elapsed);
    } else {
      const { session, view, level } = active;
      const { player, boosts } = session;
      const columns = level.stage.width;
      // Blend between the last two steps so motion stays smooth at any refresh rate.
      const blend = this.state === 'playing' ? this.accumulator / TICK_SECONDS : 1;
      const x = this.previous.x + (player.x - this.previous.x) * blend;
      const y = this.previous.y + (player.y - this.previous.y) * blend;

      if(!this.stream)view.sync((key) => session.world.isRemoved(key),key=>session.world.crumbleProgress(key));
      this.playerView.update(
        {
          x,
          y,
          facing: player.facing,
          grounded: player.grounded, climbing: player.climbing, vx: player.vx, vy: player.vy, wallSide: player.wallSide,
          wallSliding:player.wallSliding,slidePose:player.slidePose,
          shield: boosts.shield,
          speedBoost: boosts.remaining('speed') > 0,
          jumpBoost: boosts.remaining('jump') > 0,
        },
        columns,this.state==='playing'?elapsed:0
      );
      this.camera.update(camera, x, y, columns, elapsed);
      this.presentationTime+=Math.max(0,elapsed);
      if(this.stream){
        this.stream.draw(camera.position,this.runSeconds,y);
        this.heightBar.updateEndless(this.altitude,this.dependencies.storage.bestHeight(this.theme));
      }else{
        view.updateTorchLights(camera.position,this.presentationTime);
        this.drawGhost(y,blend,columns);
      }
    }

    const ghostShown = this.dependencies.storage.ghostEnabled;
    this.hud.update({
      level: this.stream?Math.floor(this.altitude/this.stream.height)+1:this.tracker.level,
      seed: this.tracker.seed,
      ...(this.stream?{endless:{peak:this.highest,best:this.dependencies.storage.bestHeight(this.theme),lava:this.theme==='lava'?this.lavaLevel:undefined}}:{}),
      looping: this.looping,
      levelMilliseconds: this.tracker.levelMilliseconds,
      runMilliseconds: this.tracker.runMilliseconds,
      ghostDeltaMilliseconds: ghostShown ? (this.attempt?.deltaMilliseconds ?? null) : null,
      best: this.dependencies.storage.bestTimes(this.tracker.seed),
      overall: this.dependencies.storage.fastest(1)[0] ?? null,
      height: this.altitude,
      slots: active?.session.boosts.slots ?? [null, null],
      shield: active?.session.boosts.shield ?? false,
      invincibleSeconds: active?.session.boosts.invincibleSeconds ?? 0,
      hops: active?.session.player.hops ?? 0,
      effects: (['speed', 'jump'] as const)
        .map((kind) => ({ kind, seconds: active?.session.boosts.remaining(kind) ?? 0 }))
        .filter((effect) => effect.seconds > 0),
      notice:
        this.state === 'loading'
          ? 'Building level…'
          : this.state === 'waiting'
            ? 'Preparing the next section…'
            : '',
      ...(this.countdownRemaining > 0 ? { countdown: String(Math.ceil(this.countdownRemaining)) } :
        this.goRemaining > 0 ? { countdown: 'GO!' } : {}),
      timerCentered: this.timerCenterRemaining > 0,
    });
  }

  /** Places the ghost at the same moment as the drawn player and updates the height bar. */
  private drawGhost(playerY: number, blend: number, columns: number): void {
    const attempt = this.attempt;
    if (!attempt) return;
    const { recorder, startY, exitY } = attempt;
    const rival = this.dependencies.storage.ghostEnabled ? attempt.rival : null;
    // The player is drawn between the last two steps, so the ghost is too.
    const pose = rival ? ghostPose(rival, recorder.ticks - 1 + blend) : null;

    this.ghostView.group.visible = pose !== null;
    if (pose) {
      this.ghostView.update(
        { ...pose, shield: false, speedBoost: false, jumpBoost: false },
        columns,0
      );
    }
    this.heightBar.update(
      climbProgress(playerY, startY, exitY),
      // A ghost that has finished stays marked at the top.
      !rival ? null : pose ? climbProgress(pose.y, startY, exitY) : 1
    );
  }
}
