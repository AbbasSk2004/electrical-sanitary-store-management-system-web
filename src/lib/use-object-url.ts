import * as React from 'react';

/**
 * A stable object URL for a local `File`, revoked when the file changes or the
 * component unmounts.
 *
 * A browser preview of a not-yet-uploaded file has to come from
 * `URL.createObjectURL`, and every such URL pins the file's bytes in memory until
 * it is revoked. This hook puts the create and the revoke in one place so no
 * screen can add a preview and forget the cleanup.
 */
function createPreview(file: File | null) {
  let url: string | null = null;
  return {
    snapshot: () => url,
    subscribe: () => {
      if (!file) return () => {};
      const current = URL.createObjectURL(file);
      url = current;
      return () => {
        URL.revokeObjectURL(current);
        url = null;
      };
    },
  };
}

export function useObjectUrl(file: File | null): string | null {
  const preview = React.useMemo(() => createPreview(file), [file]);
  return React.useSyncExternalStore(preview.subscribe, preview.snapshot, () => null);
}
