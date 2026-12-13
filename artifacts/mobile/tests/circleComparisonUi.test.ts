import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import colors from '../constants/colors';

test('comparison shows requested and offered values with explicit unknown and different states', async () => {
  (globalThis as any).React = { createElement: (type: any, props: any, ...children: any[]) => ({ type, props: {...props, children} }) };
  const mocks = new Map([
    ['react-native', `export const View='View';`],
    ['@expo/vector-icons', `export const Feather='Icon';`],
    ['@/components/AppText', `export const Text='Text';`],
    ['@/contexts/I18nContext', `export const useI18n=()=>({language:globalThis.comparisonEnglish?'en':'ar',isRTL:!globalThis.comparisonEnglish,fonts:{regular:'r',medium:'m',bold:'b'}});`],
    ['@/hooks/useColors', `export const useColors=()=>(${JSON.stringify(colors.light)});`],
    ['@/services/matchingPresentation', `export const matchingComparisonRows=()=>[{field:'price',label:'السعر',requested:'حتى 800',offered:'900',status:'not_met',statusLabel:'غير متوافق'},{field:'availability',label:'التوفر',requested:'متاح',offered:'غير مسجل',status:'unknown',statusLabel:'يحتاج تأكيد'},{field:'bathrooms',label:'الحمامات',requested:'2 فأكثر',offered:'3',status:'matched',statusLabel:'متوافق'}];`],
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
    assert.equal(all.filter(n=>n.type==='Icon'&&n.props.name==='check-circle').length,1);
    assert.equal(all.filter(n=>n.type==='Icon'&&n.props.name==='help-circle').length,1);
    assert.equal(all.filter(n=>n.type==='Icon'&&n.props.name==='alert-circle').length,1);
    for (const [field, surface, foreground] of [
      ['price', colors.light.differenceSurface, colors.light.differenceForeground],
      ['availability', colors.light.unconfirmedSurface, colors.light.unconfirmedForeground],
      ['bathrooms', colors.light.agreementSurface, colors.light.agreementForeground],
    ]) {
      const row=all.find(n=>n.props.testID===`match-comparison-${field}`);
      assert.equal(row.props.style.backgroundColor,surface);
      assert.equal(row.props.style.flexDirection,'row-reverse');
      assert.equal(nodes(row).find(n=>n.type==='Icon').props.color,foreground);
      assert.equal(nodes(row).filter(n=>n.type==='Text').at(-1).props.style.color,foreground);
    }
    assert.match(JSON.stringify(tree),/2 فأكثر/);
    (globalThis as any).comparisonEnglish=true;
    const english=MatchComparisonTable({result:{} as any,requirement:{} as any});
    assert.match(JSON.stringify(english),/Criterion/);
    assert.equal(nodes(english).find(n=>n.props.testID==='match-comparison-price').props.style.flexDirection,'row');
  } finally {delete (globalThis as any).comparisonEnglish;hooks.deregister();}
});
