import rootPackage from '../../../package.json' with { type: 'json' };

/** HamComms's version, from the root package.json (bundled into the production build). */
export const APP_VERSION: string = rootPackage.version;
