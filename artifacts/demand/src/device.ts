import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { createDemandCustomerApi } from "@workspace/demand";
import { DemandRequests, type TextStorage } from "./requests";

export const DEMO = process.env.EXPO_PUBLIC_DEMAND_DEMO === "1";
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
export const CONFIGURED = DEMO || Boolean(url && publishableKey);

const secureStorage: TextStorage =
  Platform.OS === "web"
    ? AsyncStorage
    : {
        getItem: (key) => SecureStore.getItemAsync(key),
        setItem: (key, value) => SecureStore.setItemAsync(key, value),
        removeItem: (key) => SecureStore.deleteItemAsync(key),
      };

export const requests = new DemandRequests(
  DEMO
    ? (require("./demo/server") as typeof import("./demo/server")).demoApi
    : createDemandCustomerApi({ url, publishableKey }),
  AsyncStorage,
  secureStorage,
  {
    uuid: () => Crypto.randomUUID(),
    secret: () =>
      Array.from(Crypto.getRandomBytes(32), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join(""),
  },
);
