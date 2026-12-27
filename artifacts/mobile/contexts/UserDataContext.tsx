import { incomingImportNative } from "@/services/incomingImportNative";
import { exportManualBackup } from "@/services/manualBackupDevice";
import { createManualBackupJob } from "@/services/manualBackupJob";
import React, { createContext, useContext, useEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { store } from "@/services/persistence";
import * as draft from "@/services/draft";
import { assistantRepository } from "@/services/dailyAssistantDevice";
import { matchNoticeRepository } from "@/services/matchNoticeDevice";
import type { createAccountRepositoriesDevice } from "@/services/accountRepositoriesDevice";
import { createDraftRepository } from "@/services/draft";
import * as capture from "@/services/propertyCaptureSave";
import * as edit from "@/services/propertyUpdateRecovery";
import * as enrich from "@/services/propertyEnrichmentRecovery";
import * as studio from "@/services/studioSave";
import * as deletion from "@/services/propertyDeletion";
import { cleanupDeletedProperties } from "@/services/propertyDeletionCleanup";
import { createAssistantRepository } from "@/services/dailyAssistantRepository";
import { createMatchNoticeRepository } from "@/services/matchNotifications";
import * as media from "@/services/attachments";
import * as FileSystem from "expo-file-system";
import { assertOwnedMediaUri } from "@/services/accountMedia";
import { Platform } from "react-native";

export type UserResources = ReturnType<typeof createAccountRepositoriesDevice>;
const backupJobFor = (resources: UserResources) =>
  createManualBackupJob((profile, progress) =>
    exportManualBackup(resources, profile, progress),
  );
const Context = createContext<ReturnType<typeof buildUserData> | null>(null);
const legacy = {
  backupJob: undefined as ReturnType<typeof backupJobFor> | undefined,
  exportBackup: undefined as
    | undefined
    | ((
        profile: unknown,
        progress?: (files: number) => void,
      ) => ReturnType<typeof exportManualBackup>),
  subscribeSync: (_listener: () => void) => () => {},
  store,
  storage: AsyncStorage,
  draft,
  assistantRepository,
  matchNoticeRepository,
  recovery: { ...capture, ...edit, ...enrich, ...studio, ...deletion },
  media: {
    ...media,
    access: undefined as
      import("@/services/accountMedia").MediaAccess | undefined,
  },
};

export function buildUserData(resources: UserResources) {
  const { scope, storage } = resources;
  const at = <F extends (...args: any[]) => any>(fn: F, position: number): F =>
    ((...args: any[]) => {
      scope.assertActive();
      args[position] = storage;
      return fn(...args);
    }) as F;
  const options = <F extends (options: any) => any>(
    fn: F,
    field = "storage",
  ): F =>
    ((value: any) => {
      scope.assertActive();
      return fn({ ...value, [field]: storage });
    }) as F;
  const recovery = {
    ...capture,
    ...edit,
    ...enrich,
    ...studio,
    ...deletion,
    persistCapturedDetails: at(capture.persistCapturedDetails, 3),
    prepareCapturedDetails: at(capture.prepareCapturedDetails, 2),
    loadPreparedCapturedDetails: at(capture.loadPreparedCapturedDetails, 1),
    finalizeCapturedDetails: at(capture.finalizeCapturedDetails, 2),
    recoverPreparedCapturedDetails: at(
      capture.recoverPreparedCapturedDetails,
      1,
    ),
    createEditDraft: at(edit.createEditDraft, 1),
    loadPropertyEditDraft: at(edit.loadPropertyEditDraft, 1),
    savePropertyEditDraft: at(edit.savePropertyEditDraft, 2),
    discardPropertyEditDraft: at(edit.discardPropertyEditDraft, 2),
    loadPropertyUpdateOperation: at(edit.loadPropertyUpdateOperation, 0),
    persistPropertyUpdateOperation: at(edit.persistPropertyUpdateOperation, 1),
    executePropertyUpdateRecovery: options(edit.executePropertyUpdateRecovery),
    loadPropertyEnrichmentDraft: at(enrich.loadPropertyEnrichmentDraft, 1),
    savePropertyEnrichmentDraft: at(enrich.savePropertyEnrichmentDraft, 2),
    clearConfirmedPropertyEnrichmentDraft: at(
      enrich.clearConfirmedPropertyEnrichmentDraft,
      1,
    ),
    saveStudioPropertyFromPersonSource: options(
      studio.saveStudioPropertyFromPersonSource,
    ),
    saveStudioProperty: options(studio.saveStudioProperty),
    retryStudioPropertyRecovery: options(studio.retryStudioPropertyRecovery),
    deleteSavedProperty: options(
      deletion.deleteSavedProperty,
      "evidenceStorage",
    ),
    deleteSavedPropertySnapshot: options(
      deletion.deleteSavedPropertySnapshot,
      "evidenceStorage",
    ),
  };
  const access = {
    assertActive: scope.assertActive,
    assertUri: (uri: string) => {
      scope.assertActive();
      if (Platform.OS !== "web")
        assertOwnedMediaUri(
          uri,
          new FileSystem.Directory(
            FileSystem.Paths.document,
            resources.mediaDirectory,
          ).uri,
        );
    },
    cacheDirectory: resources.mediaDirectory,
  };
  const scopedMedia = {
    access,
    ...media,
    createIndexedDbWebAttachmentBlobStore: () =>
      scope.guard(
        media.createIndexedDbWebAttachmentBlobStore(
          resources.mediaDatabaseName,
        ),
      ),
    createExpoFileStore: (module: media.ExpoFileSystemModule) => {
      const base = media.createExpoFileStore(module, resources.mediaDirectory);
      const ownerProperties =
        new module.Directory(
          module.Paths.document,
          resources.mediaDirectory,
          "properties",
        ).uri.replace(/\/$/, "") + "/";
      const copy = (
        kind: "properties" | "requirements",
        record: string,
        id: string,
        source: media.AttachmentSource,
      ) => {
        if (
          Platform.OS === "android" &&
          incomingImportNative?.copyOwnedMedia &&
          source.uri.startsWith(ownerProperties) &&
          /^[a-zA-Z0-9_-]{1,100}$/.test(record) &&
          /^[a-zA-Z0-9_-]{1,100}$/.test(id)
        )
          return incomingImportNative.copyOwnedMedia(
            resources.mediaDirectory,
            kind,
            record,
            id,
            source.uri,
            source.mimeType,
          );
        return kind === "properties"
          ? base.copyToProperty(record, id, source)
          : base.copyToRequirement!(record, id, source);
      };
      return scope.guard({
        ...base,
        copyToProperty: (
          record: string,
          id: string,
          source: media.AttachmentSource,
        ) => copy("properties", record, id, source),
        copyToRequirement: (
          record: string,
          id: string,
          source: media.AttachmentSource,
        ) => copy("requirements", record, id, source),
      });
    },
    openAttachment: ((...args: Parameters<typeof media.openAttachment>) => {
      scope.assertActive();
      if (Platform.OS === "web")
        args[6] = scope.guard(
          media.createIndexedDbWebAttachmentBlobStore(
            resources.mediaDatabaseName,
          ),
        );
      args[7] = access;
      return media.openAttachment(...args);
    }) as typeof media.openAttachment,
  };
  let maintenance: Promise<void> | undefined;
  const cleanupAssistant = createAssistantRepository(
    resources.syncAccess.storage,
  );
  const cleanupNotices = createMatchNoticeRepository(
    resources.syncAccess.storage,
  );
  const maintainDeletions = () =>
    (maintenance ??= resources.syncAccess
      .exclusive(async () => {
        await resources.syncAccess.store.init();
        await cleanupDeletedProperties({
          store: resources.syncAccess.store,
          storage: resources.syncAccess.storage,
          assistant: cleanupAssistant,
          notices: cleanupNotices,
          async deleteFile(uri) {
            scope.assertActive();
            if (Platform.OS === "web")
              await scopedMedia
                .createIndexedDbWebAttachmentBlobStore()
                .delete(uri);
            else {
              access.assertUri(uri);
              const file = new FileSystem.File(uri);
              if (file.exists) await file.delete();
            }
          },
        });
      })
      .finally(() => {
        maintenance = undefined;
      }));
  const remove = recovery.deleteSavedProperty;
  recovery.deleteSavedProperty = async (value) => {
    const result = await remove(value);
    if (result.status === "deleted")
      await maintainDeletions().catch(() => undefined);
    return result;
  };
  return {
    maintainDeletions,
    backupJob: backupJobFor(resources),
    exportBackup: (profile: unknown, progress?: (files: number) => void) =>
      exportManualBackup(resources, profile, progress),
    subscribeSync: resources.subscribeSync,
    store: resources.store,
    storage,
    draft: createDraftRepository(storage),
    assistantRepository: resources.assistant,
    matchNoticeRepository: resources.notices,
    recovery,
    media: scopedMedia,
  };
}
export function UserDataProvider({
  value,
  children,
}: {
  value: ReturnType<typeof buildUserData>;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const maintain = () => {
      void value.maintainDeletions().catch(() => undefined);
    };
    maintain();
    return value.subscribeSync(maintain);
  }, [value]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
/** Legacy mode exists only when real-account configuration is absent at the root. */
export function useUserData() {
  return useContext(Context) ?? legacy;
}
