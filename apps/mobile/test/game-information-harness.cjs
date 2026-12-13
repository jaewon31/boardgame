// Render the real information components in existing shallow UI tests; assertions remain intact.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const root=path.resolve(__dirname,'../../..');
const jsx=(type,props)=>({type,props:props||{}});
const native=Object.fromEntries(['View','Text','Pressable','ScrollView','Modal'].map(v=>[v,v]));
native.StyleSheet={create:v=>v};
function compile(file,imports){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,performance,require(id){if(id==='react/jsx-runtime')return{jsx,jsxs:jsx,Fragment:'Fragment'};if(id in imports)return imports[id];if(id==="../design/outsideGame")return {outsideGame:{}};if(id==="../design/tokens")return {font:()=>({})};if(id==='../services/uiSound')return require('../src/services/uiSound.ts');throw Error(id);}});return exports;}
const shared=compile('packages/shared/src/handEvaluation.ts',{});
const info=compile('apps/mobile/src/services/gameInformation.ts',{'@boardgame/shared':shared});
const equity=compile('apps/mobile/src/services/showdownEquity.ts',{'@boardgame/shared':shared,'./equitySeed.ts':compile('apps/mobile/src/services/equitySeed.ts',{}),'./equityScheduling.ts':compile('apps/mobile/src/services/equityScheduling.ts',{})});
const components=compile('apps/mobile/src/components/GameInformation.tsx',{
 react:{useState:v=>[v,()=>{}],useEffect(){},useMemo:fn=>fn()},'react-native':native, 'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
 '../services/betting':compile('apps/mobile/src/services/betting.ts',{}),'../services/gameInformation':info,'../services/showdownEquity':equity,'./PokerCards':{PlayingCard:'PlayingCard'},
 // 6-5-1: the sheet close is the shared TableButton (contract stand-in: Pressable + Text title).
 '../design/TableButton':({TableButton:p=>({type:'Pressable',props:{accessibilityRole:'button',accessibilityLabel:p.accessibilityLabel??p.title,onPress:p.onPress,disabled:!!p.disabled,role:p.role,children:{type:'Text',props:{children:p.title}}}})}),
});
module.exports={info,components};
