import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const state = {
  platform: "android",
  permission: false,
  sound: true,
  calls: [] as any[],
  local: new Map<string, string>(),
  secure: new Map<string, string>(),
  token: "ExpoPushToken[abcdefgh]",
  sequence: 0,
  listener: undefined as undefined | ((response: any) => void),
};
(globalThis as any).__iosParity = state;
const stubs = new Map([
  [
    "react-native",
    `export const Platform={get OS(){return globalThis.__iosParity.platform}};export const Linking={openURL:async url=>{globalThis.__iosParity.calls.push(["openURL",url])}};`,
  ],
  ["expo-updates", `export const isEnabled=false;`],
  ["expo-constants", `export default {easConfig:{projectId:'project'}};`],
  [
    "expo-crypto",
    `export const randomUUID=()=>String(++globalThis.__iosParity.sequence);export const getRandomBytes=n=>new Uint8Array(n).fill(7);`,
  ],
  [
    "@react-native-async-storage/async-storage",
    `const s=globalThis.__iosParity;export default {getItem:async k=>s.local.get(k)??null,setItem:async(k,v)=>{s.local.set(k,v)},removeItem:async k=>{s.local.delete(k)}};`,
  ],
  [
    "expo-secure-store",
    `const s=globalThis.__iosParity;export const WHEN_UNLOCKED_THIS_DEVICE_ONLY=1;export const isAvailableAsync=async()=>true;export const getItemAsync=async k=>s.secure.get(k)??null;export const setItemAsync=async(k,v)=>{s.secure.set(k,v)};export const deleteItemAsync=async k=>{s.secure.delete(k)};`,
  ],
  [
    "./circleMatchingApi",
    `export const circleRpc=async(r,n,p)=>{globalThis.__iosParity.calls.push(['rpc',n]);return n==='vs_circle_notification_device'?true:undefined};`,
  ],
  [
    "expo-notifications",
    `const s=globalThis.__iosParity;export const AndroidImportance={HIGH:4,DEFAULT:3};export const getPermissionsAsync=async()=>({granted:s.permission,ios:{allowsSound:s.sound}});export const requestPermissionsAsync=async(...args)=>{s.calls.push(['permission',...args]);s.permission=true;return {granted:true}};export const setNotificationChannelAsync=async(...args)=>s.calls.push(['channel',...args]);export const getNotificationChannelAsync=async()=>{s.calls.push(['getChannel']);return {sound:'default',importance:4}};export const getExpoPushTokenAsync=async()=>({data:s.token});export const setNotificationHandler=()=>s.calls.push(['handler']);export const scheduleNotificationAsync=async o=>{s.calls.push(['schedule',o]);};export const addNotificationResponseReceivedListener=f=>{s.listener=f;return {remove(){s.listener=undefined}}};export const getLastNotificationResponseAsync=async()=>null;export const clearLastNotificationResponseAsync=async()=>s.calls.push(['clearResponse']);`,
  ],
]);
registerHooks({
  resolve(s, c, next) {
    return stubs.has(s)
      ? { url: "ios-parity:" + s, shortCircuit: true }
      : next(s, c);
  },
  load(u, c, next) {
    return u.startsWith("ios-parity:")
      ? {
          format: "module",
          source: stubs.get(u.slice(11))!,
          shortCircuit: true,
        }
      : next(u, c);
  },
});

const request = async () => new Response("null");
for (const platform of ["android", "ios"]) {
  test(`${platform}: registration, sound, refresh and account isolation`, async () => {
    const push = await import(
      process.env.VIEWSTATE_PUSH_TEST_SOURCE ?? "../services/circlePush"
    );
    state.platform = platform;
    state.permission = false;
    state.sound = true;
    state.calls = [];
    state.local.clear();
    state.secure.clear();
    push.setCircleForegroundOwner(platform);
    await push.setCirclePush(request, platform, true);
    assert.equal(
      state.local.get("@viewstate_circle_push_" + platform),
      state.token,
    );
    assert.deepEqual(
      state.calls.filter((c) => c[0] === "permission"),
      platform === "android"
        ? [["permission"]]
        : [
            [
              "permission",
              { ios: { allowAlert: true, allowBadge: true, allowSound: true } },
            ],
          ],
    );
    assert.deepEqual(
      state.calls.filter((c) => c[0] === "rpc").map((c) => c[1]),
      ["vs_circle_prepare_push_device", "vs_circle_register_push_device"],
    );
    assert.deepEqual(
      state.calls.filter((c) => c[0] === "channel"),
      platform === "android"
        ? Array(2).fill([
            "channel",
            "trust-circle-alerts",
            {
              name: "ViewState Trust Circle alerts",
              importance: 4,
              sound: "default",
            },
          ])
        : [],
    );
    state.calls = [];
    await push.refreshRegisteredCirclePush(request, platform);
    assert.deepEqual(
      state.calls.filter((c) => c[0] === "rpc").map((c) => c[1]),
      ["vs_circle_prepare_push_device", "vs_circle_register_push_device"],
      "foreground refresh preserves existing registration behavior",
    );
    assert.deepEqual(await push.getCirclePushStatus(request, platform), {
      permission: true,
      channelAudible: true,
      registered: true,
    });
    await push.testCircleSound(platform);
    const notification = state.calls.find((c) => c[0] === "schedule")[1];
    assert.equal(notification.content.sound, "default");
    assert.deepEqual(
      notification.trigger,
      platform === "android" ? { channelId: "trust-circle-alerts" } : null,
    );
    if (platform === "ios") {
      assert.equal(
        state.calls.some((c) => c[0] === "getChannel"),
        false,
      );
      state.sound = false;
      await assert.rejects(
        push.testCircleSound(platform),
        /CIRCLE_PUSH_CHANNEL_SILENT/,
      );
    }
    push.setCircleForegroundOwner("other");
    state.calls = [];
    await push.refreshRegisteredCirclePush(request, platform);
    assert.deepEqual(
      state.calls,
      [],
      "old account cannot register from a new account",
    );
    await push.prepareCirclePushSignOut(platform);
    assert.equal(state.local.has("@viewstate_circle_push_" + platform), false);
  });
}
test("web cannot register native push", async () => {
  const push = await import(
    process.env.VIEWSTATE_PUSH_TEST_SOURCE ?? "../services/circlePush"
  );
  state.platform = "web";
  await assert.rejects(
    push.setCirclePush(request, "web", true),
    /CIRCLE_PUSH_NATIVE_REQUIRED/,
  );
});

for (const platform of ["android", "ios"])
  test(
    platform +
      ": WhatsApp contact and text actions open compose without sending",
    async () => {
      state.platform = platform;
      state.calls = [];
      const share = await import("../services/propertyShareIntent");
      await share.openAndroidWhatsAppContactCompose("+965 50000000");
      await share.openAndroidPropertyShareCompose("شقة للإيجار");
      assert.deepEqual(state.calls, [
        ["openURL", "whatsapp://send?phone=96550000000"],
        [
          "openURL",
          "whatsapp://send?text=" + encodeURIComponent("شقة للإيجار"),
        ],
      ]);
    },
  );

for (const platform of ["android", "ios"])
  test(
    platform + ": notification tap opens once and cannot cross accounts",
    async () => {
      const push = await import("../services/circlePush");
      state.platform = platform;
      state.calls = [];
      state.local.clear();
      state.local.set("@viewstate_circle_push_owner", state.token);
      push.setCircleForegroundOwner("owner");
      const opened: (string | undefined)[] = [];
      const dispose = await push.listenForCirclePush("owner", (id) =>
        opened.push(id),
      );
      const notice = "11111111-1111-4111-8111-111111111111";
      const response = {
        notification: {
          request: {
            identifier: "one",
            content: { data: { kind: "trust-circle-match", noticeId: notice } },
          },
        },
      };
      state.listener!(response);
      await new Promise((resolve) => setImmediate(resolve));
      assert.deepEqual(opened, [notice]);
      state.listener!(response);
      await new Promise((resolve) => setImmediate(resolve));
      assert.deepEqual(opened, [notice]);
      push.setCircleForegroundOwner("other");
      state.listener!({
        ...response,
        notification: {
          request: { ...response.notification.request, identifier: "two" },
        },
      });
      await new Promise((resolve) => setImmediate(resolve));
      assert.deepEqual(opened, [notice]);
      dispose!();
      assert.equal(state.listener, undefined);
    },
  );
