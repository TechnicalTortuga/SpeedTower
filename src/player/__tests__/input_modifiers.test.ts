import { afterEach, describe, expect, it, vi } from 'vitest';
import { KeyboardInput } from '../input';

afterEach(()=>vi.unstubAllGlobals());
describe('slide modifier input',()=>{
  it('accepts Option/Alt with movement while leaving Command and Control shortcuts alone',()=>{
    vi.stubGlobal('HTMLInputElement',class {});
    vi.stubGlobal('HTMLButtonElement',class {});
    const handlers=new Map<string,(event:KeyboardEvent)=>void>();
    const input=new KeyboardInput();
    input.attach({addEventListener:(name:string,fn:(event:KeyboardEvent)=>void)=>handlers.set(name,fn)} as unknown as Window);
    const key=(code:string,flags:Partial<KeyboardEvent>={})=>({code,target:{},preventDefault:vi.fn(),...flags}) as unknown as KeyboardEvent;
    handlers.get('keydown')!(key('AltLeft',{altKey:true}));
    handlers.get('keydown')!(key('KeyA',{altKey:true}));
    expect(input.takeTick()).toMatchObject({slidePressed:true,move:1});
    input.clear();
    handlers.get('keydown')!(key('KeyC',{metaKey:true}));
    handlers.get('keydown')!(key('KeyC',{ctrlKey:true}));
    expect(input.takeTick().slidePressed).toBe(false);
  });
});
