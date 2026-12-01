import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

test('comparison shows requested and offered values with explicit unknown and different states', async () => {
  (globalThis as any).React = { createElement: (type: any, props: any, ...children: any[]) => ({ type, props: {...props, children} }) };
  const mocks = new Map([
    ['react-native', `export const View='View';`],
    ['@expo/vector-icons', `export const Feather='Icon';`],
    ['@/components/AppText', `export const Text='Text';`],
    ['@/contexts/I18nContext', `export const useI18n=()=>({language:'ar',isRTL:true,fonts:{regular:'r',medium:'m',bold:'b'}});`],
    ['@/hooks/useColors', `export const useColors=()=>({primary:'#155E63',foreground:'#183A3D',mutedForeground:'#617475'});`],
    ['@/services/matchingPresentation', `export const matchingComparisonRows=()=>[{field:'price',label:'السعر',requested:'حتى 800',offered:'900',status:'different',statusLabel:'اختلاف'},{field:'availability',label:'التوفر',requested:'متاح',offered:'غير مسجل',status:'unknown',statusLabel:'يحتاج تأكيد'}];`],
  ]);
  const hooks = registerHooks({resolve(name,ctx,next){return mocks.has(name)?{url:'comparison-test:'+name,shortCircuit:true}:next(name,ctx);},load(url,ctx,next){return url.startsWith('comparison-test:')?{format:'module',source:mocks.get(url.slice(16))!,shortCircuit:true}:next(url,ctx);}});
  try {
    const {MatchComparisonTable}=await import('../components/MatchComparisonTable');
    const tree=MatchComparisonTable({result:{} as any,requirement:{} as any});
    const nodes=(v:any):any[]=>Array.isArray(v)?v.flatMap(nodes):v?.props?[v,...nodes(v.props.children)]:[];
    const all=nodes(tree);
    assert.match(JSON.stringify(tree),/حتى 800/);
    assert.match(JSON.stringify(tree),/900/);
    assert.match(JSON.stringify(tree),/يحتاج تأكيد/);
    assert.equal(all.filter(n=>n.type==='Icon'&&n.props.name==='check-circle').length,0);
    assert.equal(all.filter(n=>n.type==='Icon'&&n.props.name==='help-circle').length,1);
    assert.equal(all.filter(n=>n.type==='Icon'&&n.props.name==='alert-circle').length,1);
  } finally {hooks.deregister();}
});
