interface SessionStoragePort {getItem(key:string):string|null;setItem(key:string,value:string):void;removeItem(key:string):void}
/** Keep existing per-tab bytes while separating SDK broadcast channels per document. */
export function createWebAuthStorage(storage: SessionStoragePort, project: string, documentId: string) {
  const originalKey = `sb-${project}-auth-token`;
  const storageKey = `${originalKey}-document-${documentId}`;
  const localKey = (key:string) => key.startsWith(storageKey) ? originalKey + key.slice(storageKey.length) : key;
  return {storageKey, storage:{
    getItem: async(key:string)=>storage.getItem(localKey(key)),
    setItem: async(key:string,value:string)=>storage.setItem(localKey(key),value),
    removeItem: async(key:string)=>storage.removeItem(localKey(key)),
  }};
}
