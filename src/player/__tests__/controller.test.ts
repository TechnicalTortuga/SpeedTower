import { describe, expect, it } from 'vitest';
import { BlockType } from '../../world/block_types';
import { VoxelStage } from '../../world/stage';
import { LevelWorld } from '../collision';
import {
  createPlayer,
  launch,
  stepPlayer,
  type MoveInput,
  type PlayerState,
} from '../controller';
import { KeyboardInput } from '../input';
import { KeyBindings } from '../keybindings';

type Block = readonly [number, number, BlockType];

function world(blocks: readonly Block[] = []): LevelWorld {
  const stage = new VoxelStage(0, 24, 20, 2);
  for (let x = 0; x < stage.width; x += 1) stage.setVoxel(x, 0, 1, BlockType.SOLID);
  for (const [x, y, type] of blocks) stage.setVoxel(x, y, 1, type);
  return new LevelWorld(stage);
}

const column = (x: number, from: number, to: number, type = BlockType.SOLID): Block[] =>
  Array.from({ length: to - from + 1 }, (_, i) => [x, from + i, type]);

const row = (from: number, to: number, y: number, type = BlockType.SOLID): Block[] =>
  Array.from({ length: to - from + 1 }, (_, i) => [from + i, y, type]);

const IDLE: MoveInput = {
  move: 0,
  climb: 0,
  jumpPressed: false,
  jumpHeld: false,
  sprint: false,
};

/**
 * Runs the same input for several steps. A jump press counts only on the first step
 * and stays held unless `jumpHeld` says otherwise.
 */
function run(
  player: PlayerState,
  level: LevelWorld,
  ticks: number,
  input: Partial<MoveInput> = {}
): void {
  const jumpHeld = input.jumpHeld ?? input.jumpPressed ?? false;
  for (let tick = 0; tick < ticks; tick += 1) {
    const jumpPressed = tick === 0 && (input.jumpPressed ?? false);
    stepPlayer(player, { ...IDLE, ...input, jumpPressed, jumpHeld }, level);
  }
}

/** Highest point of a jump held for the given number of steps. */
function apex(player: PlayerState, level: LevelWorld, heldTicks = 120): number {
  let highest = player.y;
  for (let tick = 0; tick < 120; tick += 1) {
    const input = { ...IDLE, jumpPressed: tick === 0, jumpHeld: tick < heldTicks };
    stepPlayer(player, input, level);
    highest = Math.max(highest, player.y);
  }
  return highest;
}

describe('ground slides', () => {
  it('coasts for a short time after releasing movement, then stops', () => {
    const player=createPlayer(2.5,1),level=world();
    run(player,level,5,{move:1});
    stepPlayer(player,{...IDLE,slidePressed:true},level);
    const start=player.x;
    run(player,level,12);
    expect(player.x).toBeGreaterThan(start+.5);
    expect(player.vx).toBeGreaterThan(0);
    expect(player.slidePose).toBe(true);
    run(player,level,60);
    expect(player.slidePose).toBe(false);
    expect(player.vx).toBe(0);
  });
  it('commits to the initial direction but allows a jump to end the slide', () => {
    const player=createPlayer(2.5,1),level=world();
    stepPlayer(player,{...IDLE,move:1,slidePressed:true},level);
    run(player,level,10,{move:-1});
    expect(player.vx).toBeGreaterThan(0);
    expect(player.facing).toBe(1);
    stepPlayer(player,{...IDLE,jumpPressed:true,jumpHeld:true},level);
    expect(player.vy).toBeGreaterThan(0);
    expect(player.slideRemaining).toBe(0);
    expect(player.slidePose).toBe(false);
  });
  it('stops safely against walls and cannot begin while stationary or airborne', () => {
    const level=world(column(6,1,4));
    const player=createPlayer(5.2,1);
    stepPlayer(player,{...IDLE,move:1,slidePressed:true},level);
    run(player,level,20);
    expect(player.x).toBeLessThanOrEqual(5.65);
    expect(player.slideRemaining).toBe(0);
    expect(player.vx).toBe(0);
    const idle=createPlayer(2.5,1);
    stepPlayer(idle,{...IDLE,slidePressed:true},level);
    expect(idle.slideRemaining).toBe(0);
    idle.grounded=false;idle.y=5;
    stepPlayer(idle,{...IDLE,move:1,slidePressed:true},level);
    expect(idle.slideRemaining).toBe(0);
  });
});

describe('running and jumping', () => {
  it('stands on the floor and runs at eight blocks per second', () => {
    const player = createPlayer(2.5, 1);
    run(player, world(), 120, { move: 1 });
    expect(player.x).toBeCloseTo(10.5, 5);
    expect(player.y).toBe(1);
    expect(player.grounded).toBe(true);
  });

  it('sprints a third faster, on the ground and in the air', () => {
    const level = world();
    const player = createPlayer(2.5, 1);
    run(player, level, 1, { move: 1, sprint: true });
    expect(player.vx).toBeCloseTo(8 * 1.33, 5);
    run(player, level, 1, { move: 1, sprint: true, jumpPressed: true });
    expect(player.grounded).toBe(false);
    expect(player.vx).toBeCloseTo(8 * 1.33, 5);
  });

  it('does not add sprint on top of a faster speed boost', () => {
    const player = createPlayer(2.5, 1);
    const boosted = { speedMultiplier: 1.75, jumpSpeed: 1, wallJumpSpeed: 1 };
    stepPlayer(player, { ...IDLE, move: 1, sprint: true }, world(), boosted);
    expect(player.vx).toBeCloseTo(14, 5);
  });

  it('jumps three and a half blocks and lands again', () => {
    const player = createPlayer(2.5, 1);
    expect(apex(player, world()) - 1).toBeCloseTo(3.5, 2);
    expect(player.y).toBe(1);
    expect(player.grounded).toBe(true);
  });

  it('hops lower when jump is released early', () => {
    const tap = apex(createPlayer(2.5, 1), world(), 1) - 1;
    const short = apex(createPlayer(2.5, 1), world(), 12) - 1;
    expect(tap).toBeLessThan(1);
    expect(short).toBeGreaterThan(tap);
    expect(short).toBeLessThan(2.5);
  });

  it('changes direction instantly in the air', () => {
    const level = world();
    const player = createPlayer(8.5, 1);
    run(player, level, 10, { move: 1, jumpPressed: true });
    run(player, level, 1, { move: -1, jumpHeld: true });
    expect(player.vx).toBe(-8);
    run(player, level, 1, { jumpHeld: true });
    expect(player.vx).toBe(0);
  });

  it('stops at walls without entering them', () => {
    const player = createPlayer(2.5, 1);
    run(player, world(column(6, 1, 4)), 120, { move: 1 });
    expect(player.x).toBeCloseTo(6 - 0.35, 5);
  });

  it('wraps around the tower', () => {
    const player = createPlayer(23.5, 1);
    const level = world(column(2, 1, 4));
    run(player, level, 120, { move: 1 });
    expect(player.x).toBeCloseTo(26 - 0.35, 5);
  });

  it('passes up through one-way platforms and lands on them', () => {
    const player = createPlayer(2.5, 1);
    run(player, world(row(1, 3, 2, BlockType.ONE_WAY_PLATFORM)), 120, { jumpPressed: true });
    expect(player.y).toBe(3);
  });

  it('hits solid ceilings', () => {
    const player = createPlayer(2.5, 1);
    expect(apex(player, world(row(1, 3, 3)))).toBeCloseTo(3 - 1.6, 5);
  });

  it('still jumps just after walking off a ledge', () => {
    const level = world(row(0, 3, 5));
    const player = createPlayer(3.5, 6);
    while (player.grounded) run(player, level, 1, { move: 1 });
    run(player, level, 1, { move: 1, jumpPressed: true });
    expect(player.vy).toBeGreaterThan(14);
  });
});

describe('fast fall', () => {
  const airborne = (): PlayerState => {
    const player = createPlayer(2.5, 15);
    player.grounded = false;
    return player;
  };

  it('drops quickly as soon as down is pressed, even while rising', () => {
    const player = airborne();
    player.vy = 10;
    run(player, world(), 1, { climb: -1 });
    expect(player.vy).toBeLessThanOrEqual(-20);
    run(player, world(), 70, { climb: -1 });
    expect(player.vy).toBeGreaterThanOrEqual(-45);
  });

  it('reaches a higher top speed than a normal fall and lands safely', () => {
    const level = world();
    const player = createPlayer(2.5, 18);
    player.grounded = false;
    let fastest = 0;
    for (let tick = 0; tick < 120; tick += 1) {
      run(player, level, 1, { climb: -1 });
      fastest = Math.min(fastest, player.vy);
    }
    expect(fastest).toBeLessThan(-32);
    expect(player.y).toBe(1);
  });

  it('does not cancel a jump made while down is held', () => {
    const level = world();
    const player = createPlayer(2.5, 1);
    run(player, level, 20, { climb: -1, jumpPressed: true });
    expect(player.vy).toBeGreaterThan(0);
    // Pressing down again dives.
    run(player, level, 1, { jumpHeld: true });
    run(player, level, 1, { climb: -1, jumpHeld: true });
    expect(player.vy).toBeLessThanOrEqual(-20);
  });

  it('does not cancel a bounce while down is held', () => {
    const player = airborne();
    launch(player, 20);
    run(player, world(), 10, { climb: -1 });
    expect(player.vy).toBeGreaterThan(0);
  });
});

describe('bunny hopping', () => {
  const RIGHT = { move: 1, jumpHeld: true } as const;

  /** Jumps, then runs until the player is back on the ground. */
  function hop(player: PlayerState, level: LevelWorld): void {
    run(player, level, 1, { ...RIGHT, jumpPressed: true });
    while (!player.grounded) run(player, level, 1, RIGHT);
  }

  function chain(level: LevelWorld, jumps: number): PlayerState {
    const player = createPlayer(2.5, 1);
    for (let jump = 0; jump < jumps; jump += 1) hop(player, level);
    return player;
  }

  it('adds a little speed for each jump made on landing, up to five', () => {
    const level = world();
    expect(chain(level, 1).hops).toBe(0);
    expect(chain(level, 3).hops).toBe(2);
    const player = chain(level, 9);
    expect(player.hops).toBe(5);
    expect(player.vx).toBeCloseTo(8 * 1.25, 5);
  });

  it('counts a jump pressed just before landing', () => {
    const level = world();
    const player = createPlayer(2.5, 1);
    run(player, level, 1, { ...RIGHT, jumpPressed: true });
    while (player.vy > 0 || player.y > 1.6) run(player, level, 1, RIGHT);
    run(player, level, 1, { ...RIGHT, jumpPressed: true });
    while (player.hops === 0 && player.y < 3) run(player, level, 1, RIGHT);
    expect(player.hops).toBe(1);
  });

  it('ends the chain when the jump comes too late', () => {
    const level = world();
    const player = chain(level, 3);
    run(player, level, 14, RIGHT);
    expect(player.hops).toBe(0);
    run(player, level, 1, { ...RIGHT, jumpPressed: true });
    expect(player.hops).toBe(0);
  });

  it('gives nothing for mashing jump', () => {
    const level = world();
    const player = createPlayer(2.5, 1);
    let most = 0;
    for (let press = 0; press < 60; press += 1) {
      run(player, level, 10, { ...RIGHT, jumpPressed: true });
      most = Math.max(most, player.hops);
    }
    expect(most).toBe(0);
  });

  it.each([-1, 0] as const)('ends the chain when direction becomes %i', (move) => {
    const level = world();
    const player = chain(level, 4);
    run(player, level, 1, { move });
    expect(player.hops).toBe(0);
    expect(Math.abs(player.vx)).toBe(move === 0 ? 0 : 8);
  });

  it('ends the chain at a wall', () => {
    const player = chain(world(), 4);
    const wall = world(column(Math.floor(player.x) + 2, 1, 10));
    run(player, wall, 60, RIGHT);
    expect(player.hops).toBe(0);
  });

  it('keeps boosted speed within the limit', () => {
    const level = world();
    const player = chain(level, 7);
    const boosted = { speedMultiplier: 1.75, jumpSpeed: 16, wallJumpSpeed: 14 };
    stepPlayer(player, { ...IDLE, move: 1 }, level, boosted);
    expect(player.vx).toBe(16);
  });
});

describe('dropping through platforms', () => {
  const stacked = (): LevelWorld =>
    world([
      ...row(1, 4, 6, BlockType.ONE_WAY_PLATFORM),
      ...row(1, 4, 3, BlockType.ONE_WAY_PLATFORM),
    ]);

  it('falls to the next platform after a tap of down', () => {
    const level = stacked();
    const player = createPlayer(2.5, 7);
    run(player, level, 1, { climb: -1 });
    run(player, level, 120);
    expect(player.y).toBe(4);
  });

  it('falls through every platform while down is held', () => {
    const player = createPlayer(2.5, 7);
    run(player, stacked(), 120, { climb: -1 });
    expect(player.y).toBe(1);
    expect(player.grounded).toBe(true);
  });

  it('stays on solid ground', () => {
    const player = createPlayer(2.5, 4);
    run(player, world(row(1, 4, 3)), 60, { climb: -1 });
    expect(player.y).toBe(4);
  });

  it('climbs down a ladder below instead of falling', () => {
    const level = world([
      ...row(3, 4, 6, BlockType.ONE_WAY_PLATFORM),
      ...column(2, 1, 6, BlockType.VINES),
    ]);
    const player = createPlayer(2.5, 7);
    run(player, level, 10, { climb: -1 });
    expect(player.climbing).toBe(true);
    expect(player.y).toBeCloseTo(7 - 14 / 12, 1);
  });
});

describe('ladders', () => {
  const blocks: Block[] = [
    ...column(5, 1, 6, BlockType.VINES),
    ...column(6, 1, 4),
    ...row(6, 10, 5),
  ];

  it('climbs faster than running and stops level with the top', () => {
    const level = world(blocks);
    const player = createPlayer(5.5, 1);
    run(player, level, 30, { climb: 1 });
    expect(player.y - 1).toBeCloseTo(3.5, 1);
    run(player, level, 120, { climb: 1 });
    expect(player.y).toBe(7);
    expect(player.climbing).toBe(true);
  });

  it('steps off the top onto a ledge', () => {
    const level = world(blocks);
    const player = createPlayer(5.5, 1);
    run(player, level, 120, { climb: 1 });
    run(player, level, 40, { move: 1 });
    expect(player.y).toBe(6);
    expect(player.x).toBeGreaterThan(6.5);
    expect(player.grounded).toBe(true);
  });

  it('climbs down from the ledge', () => {
    const level = world(blocks);
    const player = createPlayer(5.9, 6);
    run(player, level, 120, { climb: -1 });
    expect(player.y).toBe(1);
    expect(player.grounded).toBe(true);
  });

  it('can be jumped off while holding up', () => {
    const level = world(column(5, 1, 6, BlockType.VINES));
    const player = createPlayer(5.5, 1);
    run(player, level, 20, { climb: 1 });
    run(player, level, 5, { climb: 1, jumpPressed: true });
    expect(player.climbing).toBe(false);
    expect(player.vy).toBeGreaterThan(14);
  });
});

describe('walls', () => {
  it('slides slowly while pushing into a wall', () => {
    const level = world(column(6, 1, 18));
    const player = createPlayer(5.65, 12);
    player.grounded = false;
    run(player, level, 60, { move: 1 });
    expect(player.vy).toBe(-3);
  });

  it('jumps up and away from a wall', () => {
    const level = world(column(6, 1, 18));
    const player = createPlayer(5.65, 8);
    player.grounded = false;
    run(player, level, 5, { move: 1 });
    run(player, level, 1, { move: 1, jumpPressed: true });
    expect(player.vy).toBeGreaterThan(13);
    expect(player.vx).toBe(-8);
    // Steering stays locked briefly, then returns.
    run(player, level, 18, { move: 1, jumpHeld: true });
    expect(player.vx).toBe(-8);
    run(player, level, 6, { move: 1, jumpHeld: true });
    expect(player.vx).toBe(8);
  });

  it('jumps again from the same wall while held into it', () => {
    const level = world(column(6, 1, 18));
    const player = createPlayer(5.65, 4);
    player.grounded = false;
    run(player, level, 2, { move: 1 });
    for (let jump = 0; jump < 3; jump += 1) {
      const height = player.y;
      run(player, level, 1, { move: 1, jumpPressed: true });
      expect(player.vx).toBe(-8);
      expect(player.vy).toBeGreaterThan(13);
      run(player, level, 50, { move: 1, jumpHeld: true });
      expect(player.x).toBeCloseTo(5.65, 5);
      expect(player.y).toBeGreaterThan(height);
    }
  });

  it('ignores a second press while still leaving the wall', () => {
    const level = world(column(6, 1, 18));
    const player = createPlayer(5.65, 8);
    player.grounded = false;
    run(player, level, 2, { move: 1 });
    run(player, level, 1, { move: 1, jumpPressed: true });
    run(player, level, 3, { move: 1, jumpHeld: true });
    const rising = player.vy;
    run(player, level, 1, { move: 1, jumpPressed: true });
    expect(player.vy).toBeLessThan(rising);
  });

  it.each([
    [0.25, -8],
    [0.4, 0],
  ])('from a gap of %f gives sideways speed %f', (gap, speed) => {
    const player = createPlayer(5.65 - gap, 8);
    player.grounded = false;
    run(player, world(column(6, 1, 18)), 1, { jumpPressed: true });
    expect(player.vx).toBe(speed);
  });

  it.each([
    [16, true],
    [30, false],
  ])('%i steps after moving away, jumping works: %s', (ticks, allowed) => {
    const level = world(column(6, 1, 18));
    const player = createPlayer(5.65, 12);
    player.grounded = false;
    run(player, level, 2, { move: 1 });
    run(player, level, ticks, { move: -1 });
    run(player, level, 1, { move: -1, jumpPressed: true });
    expect(player.vy > 13).toBe(allowed);
  });

  it('does not slide without touching the wall', () => {
    const player = createPlayer(5.4, 12);
    player.grounded = false;
    run(player, world(column(6, 1, 18)), 30);
    expect(player.vy).toBeLessThan(-3);
  });

  it('can jump between facing walls', () => {
    const level = world([...column(3, 1, 18), ...column(6, 1, 18)]);
    const player = createPlayer(5.65, 8);
    player.grounded = false;
    run(player, level, 2, { move: 1 });
    run(player, level, 1, { move: 1, jumpPressed: true });
    run(player, level, 30, { move: -1, jumpHeld: true });
    expect(player.x).toBeCloseTo(4.35, 5);
    run(player, level, 1, { move: -1, jumpPressed: true });
    expect(player.vx).toBe(8);
    expect(player.vy).toBeGreaterThan(13);
  });

  it('cannot jump in open air', () => {
    const player = createPlayer(5.5, 8);
    player.grounded = false;
    run(player, world(), 1, { jumpPressed: true });
    expect(player.vy).toBeLessThan(0);
  });
});

describe('slopes and fragile blocks', () => {
  it.each([
    [BlockType.RAMP_UP_RIGHT, 3.5, 1],
    [BlockType.RAMP_UP_LEFT, 9.5, -1],
  ] as const)('walks up ramp %i onto the block beyond', (type, x, move) => {
    const level = world([[6, 1, type], ...(move === 1 ? row(7, 10, 1) : row(2, 5, 1))]);
    const player = createPlayer(x, 1);
    run(player, level, 100, { move });
    expect(player.y).toBe(2);
    expect(player.grounded).toBe(true);
  });

  it('treats the tall side of a ramp as a wall', () => {
    const player = createPlayer(9.5, 1);
    run(player, world([[6, 1, BlockType.RAMP_UP_RIGHT]]), 120, { move: -1 });
    expect(player.x).toBeCloseTo(7.35, 5);
  });

  it('steps up stairs', () => {
    const player = createPlayer(3.5, 1);
    run(player, world([[6, 1, BlockType.STAIRS_RIGHT], ...row(7, 10, 1)]), 100, { move: 1 });
    expect(player.y).toBe(2);
  });

  it('collapses a crumbling platform shortly after it is stood on', () => {
    const level = world(row(4, 6, 4, BlockType.CRUMBLE_PLATFORM));
    const player = createPlayer(5.5, 5);
    const tick = (count: number): void => {
      for (let i = 0; i < count; i += 1) {
        level.update(1 / 120);
        run(player, level, 1);
      }
    };
    tick(30);
    expect(player.y).toBe(5);
    tick(120);
    expect(player.y).toBe(1);
    level.reset();
    expect(level.blockAt(5, 4)).toBe(BlockType.CRUMBLE_PLATFORM);
  });
});

describe('keyboard input', () => {
  it('maps screen directions to columns and reports each press once', () => {
    const input = new KeyboardInput();
    input.press('KeyD');
    input.press('Space');
    expect(input.takeTick()).toMatchObject({ move: -1, jumpPressed: true, jumpHeld: true });
    input.press('Space');
    expect(input.takeTick()).toMatchObject({ move: -1, jumpPressed: false, jumpHeld: true });
    input.release('Space');
    expect(input.takeTick().jumpHeld).toBe(false);
    input.press('Space');
    input.release('Space');
    expect(input.takeTick()).toMatchObject({ jumpPressed: true, jumpHeld: true });
    input.clear();
    expect(input.takeTick().move).toBe(0);
  });

  it('pivots to the latest direction while the other key is still held', () => {
    const input = new KeyboardInput();
    input.press('KeyD');
    input.press('KeyA');
    expect(input.takeTick().move).toBe(1);
    // A repeated report of a held key does not make it the latest.
    input.press('KeyD');
    expect(input.takeTick().move).toBe(1);
    input.release('KeyA');
    expect(input.takeTick().move).toBe(-1);
    input.press('ArrowLeft');
    expect(input.takeTick().move).toBe(1);
    input.release('KeyD');
    expect(input.takeTick().move).toBe(1);
  });

  it('sprints while either shift key is held', () => {
    const input = new KeyboardInput();
    for (const key of ['ShiftLeft', 'ShiftRight']) {
      input.press(key);
      expect(input.takeTick().sprint).toBe(true);
      input.release(key);
      expect(input.takeTick().sprint).toBe(false);
    }
  });
  it('starts a slide once per C or Alt/Option press', () => {
    for(const key of ['KeyC','AltLeft']){
      const input=new KeyboardInput();
      input.press(key);
      expect(input.takeTick().slidePressed).toBe(true);
      expect(input.takeTick().slidePressed).toBe(false);
      input.release(key);input.press(key);
      expect(input.takeTick().slidePressed).toBe(true);
    }
  });

  it('ignores unrelated keys', () => {
    expect(new KeyboardInput().press('KeyP')).toBe(false);
  });

  it('follows rebound keys', () => {
    const bindings = new KeyBindings();
    bindings.assign('jump', 0, 'KeyP');
    const input = new KeyboardInput(bindings);
    expect(input.press('Space')).toBe(false);
    input.press('KeyP');
    expect(input.takeTick()).toMatchObject({ jumpPressed: true, jumpHeld: true });
  });

  it('gives a shared key to each of its actions', () => {
    const bindings = new KeyBindings();
    bindings.assign('jump', 1, 'KeyW');
    bindings.assign('reset', 1, 'KeyW');
    const input = new KeyboardInput(bindings);
    input.press('KeyW');
    expect(input.takeAction('reset')).toBe(true);
    expect(input.takeTick()).toMatchObject({ climb: 1, jumpPressed: true });
  });

  it('hands presses to an interceptor instead of the game', () => {
    const input = new KeyboardInput();
    const listeners = new Map<string, (event: unknown) => void>();
    input.attach({
      addEventListener: (type: string, listener: (event: unknown) => void) =>
        listeners.set(type, listener),
    } as unknown as Window);
    const seen: string[] = [];
    input.intercept((code) => {
      seen.push(code);
      return code !== 'F5';
    });

    const prevented: string[] = [];
    for (const code of ['Space', 'F5']) {
      listeners.get('keydown')!({ code, preventDefault: () => prevented.push(code) });
    }
    expect(seen).toEqual(['Space', 'F5']);
    expect(prevented).toEqual(['Space']);
    expect(input.takeTick().jumpPressed).toBe(false);
  });
});
