/** Page-builder content model. Content is DATA ONLY: no HTML, no scripts; every section maps to a registered React component. */
export const PAGE_SCHEMA_VERSION = 1;
export const MAX_SECTIONS = 60;

export type SectionConfig = {
  id: string;
  type: string;
  enabled: boolean;
  /** owner-facing label shown in the structure panel */
  name?: string;
  props: Record<string, unknown>;
};
export type PageContent = { schemaVersion: number; sections: SectionConfig[] };

export type FieldBase = { key: string; label: string; help?: string };
export type FieldDef =
  | (FieldBase & { kind: "text"; max: number; required?: boolean })
  | (FieldBase & { kind: "textarea"; max: number })
  | (FieldBase & { kind: "url"; max?: number })            // link target: safeHref
  | (FieldBase & { kind: "image"; max?: number })          // media source: safeMediaSrc
  | (FieldBase & { kind: "select"; options: { value: string; label: string }[] })
  | (FieldBase & { kind: "number"; min: number; max: number })
  | (FieldBase & { kind: "boolean" })
  | (FieldBase & { kind: "list"; maxItems: number; itemFields: FieldDef[] });

export type SectionDef = {
  type: string;
  label: string;
  description: string;
  fields: FieldDef[];
  defaults: Record<string, unknown>;
};

export type ValidationIssue = { path: string; message: string };
