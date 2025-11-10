// Global declarations to reduce TypeScript warnings for third-party bundles
export {};

declare global {
  // vis-network is loaded dynamically and attached to window.vis in the app.
  // Provide a very small, permissive type so usages like `window.vis.DataSet`
  // and `window.vis.Network` do not cause TS errors. Replace `any` with
  // more specific types if you later add @types/vis or similar.
  interface Window {
    vis?: any;
  }
}
