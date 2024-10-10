/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_GIGYA_API_KEY: string
    readonly VITE_GIGYA_DOMAIN: string
 }

interface ImportMeta {
    readonly env: ImportMetaEnv
}
