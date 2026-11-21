export type Registry<T> = {
  get: (bundleId: string) => T;
};

export function createRegistry<T>(make: (bundleId: string) => T): Registry<T> {
  const stores = new Map<string, T>();
  return {
    get(bundleId) {
      let store = stores.get(bundleId);
      if (store === undefined) {
        store = make(bundleId);
        stores.set(bundleId, store);
      }
      return store;
    },
  };
}
