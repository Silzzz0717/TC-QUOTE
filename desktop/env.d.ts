/// <reference types="vite/client" />
declare module '*.vue' { import type { DefineComponent } from 'vue'; const component: DefineComponent; export default component; }
interface Window { freight: {
  list(): Promise<any[]>; save(quote: any): Promise<any>; outcome(id: string, value: string | null): Promise<any>;
  fetchRate(): Promise<any>; exportBackup(): Promise<string | null>; restoreBackup(): Promise<any>; exportPdf(id: string): Promise<string | null>;
}; }
