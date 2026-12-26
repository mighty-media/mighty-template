/** Vite turns such an import into the address of the built file. */
declare module "*?url" {
  const url: string;
  export default url;
}
