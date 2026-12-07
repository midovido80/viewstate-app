import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

type Element = { type?: unknown; props?: Record<string, any> };
let active: any;
(globalThis as any).__quickUi = () => active;
const stubs = new Map<string, string>([
  [
    "react",
    `const createElement=(type,props,...children)=>({type,props:{...props,children:children.length>1?children:children[0]??props?.children}});const React={createElement};globalThis.React=React;export default React;
    export const useState=initial=>{const h=globalThis.__quickUi(),i=h.cursor++;if(!(i in h.state))h.state[i]=typeof initial==='function'?initial():initial;return[h.state[i],v=>{h.state[i]=typeof v==='function'?v(h.state[i]):v}];};
    export const useRef=v=>{const h=globalThis.__quickUi(),i=h.cursor++;return h.state[i]??(h.state[i]={current:v});};
    export const useMemo=f=>f();export const useCallback=f=>f;export const useEffect=()=>{};`,
  ],
  [
    "react-native",
    `export const View='View',Modal='Modal',Pressable='Pressable',TouchableOpacity='TouchableOpacity',ActivityIndicator='ActivityIndicator',FlatList='FlatList';export const Platform={OS:'android'},StyleSheet={create:v=>v},StatusBar={currentHeight:0},Linking={openSettings:async()=>{}};`,
  ],
  ["@expo/vector-icons", `export const Feather='Feather';`],
  [
    "expo-crypto",
    `export const randomUUID=()=>globalThis.crypto.randomUUID();`,
  ],
  [
    "expo-contacts",
    `export const Fields={FirstName:'firstName',LastName:'lastName',PhoneNumbers:'phoneNumbers'},SortTypes={FirstName:'firstName'};export const requestPermissionsAsync=async()=>({status:'granted'});export const getContactsAsync=async()=>({data:[{id:'a',name:'أحمد تجريبي',phoneNumbers:[{number:'+96599999999'}]}]});`,
  ],
  [
    "@/contexts/UserDataContext",
    `export const useUserData=()=>({storage:{},store:{getPeople:async()=>[],savePerson:async()=>{throw Error('draft must not save a business person')}}});`,
  ],
  [
    "@/contexts/I18nContext",
    `export const useI18n=()=>({language:'ar',isRTL:true,t:k=>k,fonts:{regular:'regular',medium:'medium',semiBold:'semiBold',bold:'bold'}});`,
  ],
  [
    "@/hooks/useColors",
    `export const useColors=()=>({background:'white',card:'white',foreground:'black',mutedForeground:'gray',border:'gray',primary:'black',destructive:'red'});`,
  ],
  [
    "@/hooks/useScreenInsets",
    `export const useScreenInsets=()=>({top:0,bottom:0});`,
  ],
  ["@/components/AppText", `export const Text='Text';`],
  ["@/components/Button", `export const Button='Button';`],
  [
    "@/components/FormField",
    `export const TextInput='TextInput',FieldSelect='FieldSelect';`,
  ],
  [
    "@/components/PhoneCountrySheet",
    `export const PhoneCountrySheet='PhoneCountrySheet';`,
  ],
  [
    "@/components/PhoneNumberText",
    `export const PhoneNumberText='PhoneNumberText';`,
  ],
  [
    "@/components/KeyboardAwareScrollViewCompat",
    `export const KeyboardAwareScrollViewCompat='KeyboardAwareScrollViewCompat';`,
  ],
  [
    "@/components/BatchContactImportModal",
    `export const BatchContactImportModal='BatchContactImportModal';`,
  ],
  [
    "@/components/ImportCancelActions",
    `export const ImportCancelActions='ImportCancelActions';`,
  ],
  [
    "expo-router",
    `export const useFocusEffect=()=>{};export const useLocalSearchParams=()=>({quickImportId:'quick-person'});export const useRouter=()=>({replace:p=>globalThis.__quickUi().routes.push(p),canGoBack:()=>false});`,
  ],
  ["@/hooks/useImportAutosave", `export const useImportAutosave=()=>{};`],
  [
    "@/services/quickCapture",
    `export const prepareQuickPersonSession=async()=>{};export const completeQuickPerson=async()=>{};export const updateQuickPersonDraft=async()=>{if(globalThis.__quickUi().cancelled)throw Error('IMPORT_CANCELLED')};`,
  ],
  [
    "@/hooks/useDraftBack",
    `export const useLocalFormDraft=options=>{const h=globalThis.__quickUi();if(!h.restored){h.restored=true;options.restore({name:'أحمد',phone:'99999999',phoneCountry:'KW',notes:'',classifications:['owner'],entryMode:'manual',draftIdentity:'draft-person'});}const persist=async()=>true;persist.discard=async()=>{h.cancelled=true};return persist;};
    export const useDraftBack=options=>({back:()=>{},exit:go=>{const h=globalThis.__quickUi();h.navigation=options.persist().then(go).catch(e=>h.blocked=e.message);}});`,
  ],
]);
registerHooks({
  resolve(s, c, next) {
    return stubs.has(s)
      ? { url: `quick-ui:${encodeURIComponent(s)}`, shortCircuit: true }
      : next(s, c);
  },
  load(url, c, next) {
    return url.startsWith("quick-ui:")
      ? {
          format: "module",
          source: stubs.get(decodeURIComponent(url.slice(9)))!,
          shortCircuit: true,
        }
      : next(url, c);
  },
});
function elements(value: unknown): Element[] {
  if (Array.isArray(value)) return value.flatMap(elements);
  if (!value || typeof value !== "object") return [];
  const node = value as Element;
  const rows =
    node.type === "FlatList"
      ? node.props?.data.flatMap((item: any) =>
          elements(node.props!.renderItem({ item })),
        )
      : [];
  return [node, ...elements(node.props?.children), ...rows];
}
async function tick() {
  await new Promise((resolve) => setImmediate(resolve));
}
test("contact draft success closes and clears the picker instead of keeping a second save action", async () => {
  active = { state: [], cursor: 0, routes: [] };
  const { BatchContactImportModal } =
    await import("../components/BatchContactImportModal");
  let closed = 0,
    saved = 0;
  const render = () => {
    active.cursor = 0;
    return BatchContactImportModal({
      visible: true,
      classifications: [],
      onClose: () => {
        closed++;
      },
      onImported: () => assert.fail("must remain drafts"),
      onSaveDrafts: async (entries) => {
        saved += entries.length;
      },
    });
  };
  elements(render())
    .find((n) => n.props?.testID === "contact-import-open")!
    .props!.onPress();
  await tick();
  elements(render())
    .find((n) => String(n.props?.testID).startsWith("contact-import-choice-"))!
    .props!.onPress();
  elements(render())
    .find((n) => n.props?.testID === "contact-import-review")!
    .props!.onPress();
  elements(render())
    .find((n) => n.props?.testID === "contact-import-confirm")!
    .props!.onPress();
  await tick();
  assert.equal(saved, 1);
  assert.equal(closed, 1);
  assert.ok(
    !elements(render()).some(
      (n) => n.props?.testID === "contact-import-confirm",
    ),
  );
});
test("confirmed deletion exits the real person editor back to intake without a cancelled autosave blocking it", async () => {
  active = {
    state: [],
    cursor: 0,
    routes: [],
    restored: false,
    cancelled: false,
  };
  const { default: NewPerson } = await import("../app/person/new");
  const render = () => {
    active.cursor = 0;
    return NewPerson();
  };
  render();
  const controls = elements(render()).find(
    (n) => n.type === "ImportCancelActions",
  )!.props!;
  await controls.discard();
  controls.exit(() => active.routes.push("/intake"));
  await active.navigation;
  assert.deepEqual(active.routes, ["/intake"]);
  assert.equal(active.blocked, undefined);
});
