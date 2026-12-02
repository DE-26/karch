import { Injectable } from '@angular/core';
import { DynamicField } from '../../models/document.model';

@Injectable({
  providedIn: 'root'
})
export class DynamicFieldsService { 
  /** raw rule-engine JSON + label map → typed DynamicField[] — single source of truth for field mapping */
			mapRuleToFields(
			  parsedRules: any[],
			  labelMap: Map<string, string>,
			  orderMap?: Map<string, number>
			): DynamicField[] {
			  const fields = parsedRules.map(r => {
				const type = String(r.type ?? 'text').trim().toLowerCase();
				const fieldType = this.normalizeRuleFieldType(type);

				return {
				  fieldName: r.field,
				  label: labelMap.get(r.field) ?? r.field,
				  fieldType,
				  required: !!r.required,
				  minLen: r.minLen,
				  maxLen: r.maxLen,
				  options: type === 'select' && Array.isArray(r.options)
					? r.options.map((s: string) => s.trim()).filter(Boolean)
					: [],
				  onLabel: type === 'checkbox' ? r.on : undefined,
				  offLabel: type === 'checkbox' ? r.off : undefined,
				  open: r.open,
				  set: r.set,
				  dependsOn: r.dependsOn,
				  disabled: !!r.disabled,
				  displayOrder: orderMap?.get(r.field)
				} as DynamicField;
			  });

			  return this.sortByDisplayOrder(fields);
			}

			/** sorts by displayOrder; fields without one go last and keep their original order */
			sortByDisplayOrder(fields: DynamicField[]): DynamicField[] {
			  return fields
				.map((f, index) => ({ f, index }))
				.sort((a, b) => {
				  const ao = a.f.displayOrder ?? Number.MAX_SAFE_INTEGER;
				  const bo = b.f.displayOrder ?? Number.MAX_SAFE_INTEGER;
				  return ao !== bo ? ao - bo : a.index - b.index;
				})
				.map(x => x.f);
			}		


    // ===================================================================
  // Rule engine decides first, Settings fills in whatever the rule doesn't define
  // ===================================================================

  /**
   * Builds the filing fields.
   *  - Rule fields: rule wins for type / required / min / max / options / popup etc.
   *    Anything the rule doesn't define comes from Settings (label, regex).
   *  - Settings fields not in the rule are still shown (built from Settings only).
   *  - Unsupported type / failed call: parsedRules is [] so everything is Settings.
   *  - Order: rule's displayOrder if it has one, otherwise Settings displayOrder.
   */
  buildFields(meta: any[], parsedRules: any[]): DynamicField[] {
    const has = (v: any) => v !== undefined && v !== null;
    const ruleMap = new Map<string, any>(parsedRules.map(r => [r.field, r]));
    const metaNames = new Set<string>();
	    // child fields: childFieldName is saved on the parent in Settings
    const parentOf = new Map<string, string>();
    meta.forEach(m => { if (m.childFieldName) parentOf.set(m.childFieldName, m.fieldName); });
    const fields: DynamicField[] = [];

    meta.forEach((m, index) => {
      metaNames.add(m.fieldName);
      const rule = ruleMap.get(m.fieldName);
      const label = m.fieldLabel ?? m.fieldName;

      let field: DynamicField;

      if (rule) {
        // rule is the main source, label comes from Settings
        field = this.mapOneRule(rule, label);
      } else {
        const metaType = String(m.fieldType ?? '').trim().toLowerCase();

         if (parentOf.has(m.fieldName)) {
          // child of a lookup parent: filled automatically, read-only, no Browse button
          field = {
            fieldName: m.fieldName,
            label,
            fieldType: 'text',
            required: false,
            options: [],
            disabled: true,
            dependsOn: parentOf.get(m.fieldName),
            lookupChild: true
          };
        } else if (metaType === 'lookup') {
          // reference-data lookup: shown as a searchable popup field
          field = {
            fieldName: m.fieldName,
            label,
            fieldType: 'popup',
            required: false,
            options: [],
            disabled: false,
            lookupType: m.lookupType,
            referenceId: m.referenceId,
            sourceType: m.sourceType
          };
        } else if (metaType === 'toggle') {
          // Settings toggle: shown as a switch, value saved as the ON/OFF label text
          field = {
            fieldName: m.fieldName,
            label,
            fieldType: 'checkbox',
            required: false,
            options: [],
            disabled: false,
            onLabel: m.onLabel || 'On',
            offLabel: m.offLabel || 'Off',
            storeAsBoolean: true
          };
        
        }else {
          const fieldType = this.metaTypeToFieldType(m.fieldType);
          if (!fieldType) return;

          field = {
            fieldName: m.fieldName,
            label,
            fieldType,
            required: false,
            options: [],
            disabled: false
          };
        }
      }

      // Settings regex: used fully when there is no rule, otherwise only for gaps in the rule
      const c = this.parseRegexConstraints(m.regex);
      if (c) {
        if (!rule) {
          field.regex = m.regex;
          field.required = c.required;
          if (field.fieldType === 'text') {
            if (c.minLen !== undefined) field.minLen = c.minLen;
            if (c.maxLen !== undefined) field.maxLen = c.maxLen;
          }
        } else {
          if (!has(rule.required)) field.required = c.required;
          if (field.fieldType === 'text') {
            if (!has(rule.minLen) && c.minLen !== undefined) field.minLen = c.minLen;
            if (!has(rule.maxLen) && c.maxLen !== undefined) field.maxLen = c.maxLen;
          }
          // the rule has no constraints at all -> keep the Settings regex for validation
          if (!has(rule.required) && !has(rule.minLen) && !has(rule.maxLen)) {
            field.regex = m.regex;
          }
        }
      }

      // order: rule's own order first, then Settings order
      field.displayOrder = has(rule?.displayOrder)
        ? rule.displayOrder
        : (m.displayOrder ?? index);

      fields.push(field);
    });

    // Rule fields that don't exist in Settings: label = field name, go to the end
    parsedRules
      .filter(r => !metaNames.has(r.field))
      .forEach(r => {
        const f = this.mapOneRule(r, r.field);
        f.displayOrder = has(r.displayOrder) ? r.displayOrder : Number.MAX_SAFE_INTEGER;
        fields.push(f);
      });  
	  

    // stable sort by display order
    return fields
      .map((f, i) => ({ f, i }))
      .sort((a, b) => {
        const ao = a.f.displayOrder ?? Number.MAX_SAFE_INTEGER;
        const bo = b.f.displayOrder ?? Number.MAX_SAFE_INTEGER;
        return ao !== bo ? ao - bo : a.i - b.i;
      })
      .map(x => x.f);
  }

				  /**
				   * Reads required / min / max from a Settings regex.
				   *   ^.+$        -> required, min 1
				   *   ^.{10,20}$  -> required, min 10, max 20
				   *   ^.*$        -> optional
				   * Required = the regex does NOT accept an empty value.
				   * Min / max are only read from simple "^<one char>{quantifier}$" patterns;
				   * for anything more complex they are left undefined.
				   */
			parseRegexConstraints(regex?: string):
					{ required: boolean; minLen?: number; maxLen?: number } | null {
					if (!regex || !regex.trim()) return null;

					let re: RegExp;
					try {
					  re = new RegExp(regex);
					} catch {
					  return null; // invalid regex: ignore it
					}

					const result: { required: boolean; minLen?: number; maxLen?: number } = {
					  required: !re.test('')
					};

					const m = /^\^(?:\.|\[[^\]]+\]|\\[wdsWDS])(\+|\*|\?|\{(\d*)(,?)(\d*)\})\$$/
					  .exec(regex.trim());
					if (!m) return result;

					const q = m[1];
					if (q === '+') {
					  result.minLen = 1;
					} else if (q === '*') {
					  result.minLen = 0;
					} else if (q === '?') {
					  result.minLen = 0;
					  result.maxLen = 1;
					} else {
					  const min = m[2] !== '' ? Number(m[2]) : 0;
					  const hasComma = m[3] === ',';
					  const max = m[4] !== '' ? Number(m[4]) : undefined;
					  result.minLen = min;
					  result.maxLen = hasComma ? max : min;   // {n} means exactly n
					}
					return result;
				  }

			private metaTypeToFieldType(type?: string): DynamicField['fieldType'] | null {
					const t = String(type ?? 'string').trim().toLowerCase();
					if (t === 'date') return 'date';
					if (t === 'number') return 'number';
					if (t === 'toggle') return 'checkbox';
					if (t === 'lookup') return null;
					return 'text';
				  }

				  /** one rule-engine entry -> DynamicField (fallback only; goes away with the rule engine) */
				  private mapOneRule(r: any, label: string): DynamicField {
					const type = String(r.type ?? 'text').trim().toLowerCase();
					return {
					  fieldName: r.field,
					  label,
					  fieldType: this.normalizeRuleFieldType(type),
					  required: !!r.required,
					  minLen: r.minLen,
					  maxLen: r.maxLen,
					  options: type === 'select' && Array.isArray(r.options)
						? r.options.map((s: string) => s.trim()).filter(Boolean)
						: [],
					  onLabel: type === 'checkbox' ? r.on : undefined,
					  offLabel: type === 'checkbox' ? r.off : undefined,
					  open: r.open,
					  set: r.set,
					  dependsOn: r.dependsOn,
					  disabled: !!r.disabled
					};
				  }     

  private normalizeRuleFieldType(type: string): DynamicField['fieldType'] {
    if (type === 'number') return 'number';
    if (type === 'select') return 'select';
    if (type === 'date') return 'date';
    if (type === 'checkbox') return 'checkbox';
    if (['popup', 'pupip', 'pupup', 'lookup'].includes(type)) return 'popup';
    return 'text';
  }

  /** seeds initial fieldValues from an existing record — checkbox fields default to offLabel when unset */
  seedValues(fields: DynamicField[], existingValues: Record<string, any> | undefined): Record<string, any> {
    const values: Record<string, any> = {};
    fields.forEach(f => {
      const existing = existingValues?.[f.fieldName];
      if (f.fieldType === 'checkbox' && (existing === undefined || existing === null)) {
        values[f.fieldName] = f.storeAsBoolean ? 'false' : (f.offLabel ?? '');
      } else {
        values[f.fieldName] = existing ?? '';
      }
    });
    return values;
  }

  isCheckboxOn(field: DynamicField, currentValue: any): boolean {
    if (field.storeAsBoolean) return String(currentValue).toLowerCase() === 'true';
    return currentValue === field.onLabel;
  }

  nextCheckboxValue(field: DynamicField, currentValue: any): any {
    if (field.storeAsBoolean) return this.isCheckboxOn(field, currentValue) ? 'false' : 'true';
    return this.isCheckboxOn(field, currentValue) ? field.offLabel : field.onLabel;
  }

  parsePopupSet(set?: string): { dataset: string; prop: string } | null {
    if (!set) return null;
    const idx = set.indexOf('-');
    if (idx === -1) return null;
    return { dataset: set.substring(0, idx), prop: set.substring(idx + 1) };
  }

  /** when a popup field is selected — returns { fieldName: value } for every field that depends on it */
    computeDependentUpdates(fields: DynamicField[], changedFieldName: string, item: Record<string, any>): Record<string, any> {
    const updates: Record<string, any> = {};
    fields
      .filter(f => f.dependsOn === changedFieldName)
      .forEach(f => {
        const set = this.parsePopupSet(f.set);
        if (set) {
          updates[f.fieldName] = item[set.prop] ?? '';
          return;
        }
        if (f.lookupChild) {
          // reference data: take the matching column from the selected row's rowData
          const row = this.parseRowData(item['rowData']);
          const col = this.findRowColumn(f, row);
          if (!col) {
            console.warn(`[Lookup child] no column in the reference row matches "${f.label}"`, row);
          }
          updates[f.fieldName] = col ? String(row[col] ?? '') : '';
        }
      });
    return updates;
  }

    parseRowData(raw: any): Record<string, any> {
    if (raw && typeof raw === 'object') return raw;
    try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
  }

  /** matches a rowData column to a field by name, ignoring case, spaces and underscores.
   *  e.g. "Book Category Code" / BP_Book_Category_Code -> "CategoryCode".
   *  strict = true: the column must equal the field name or be its ending (used by standalone lookups) */
  findRowColumn(child: DynamicField, row: Record<string, any>, strict = false): string | undefined {
    const norm = (s: string) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const targets = [norm(child.label), norm(child.fieldName)].filter(Boolean);
    let best: string | undefined;
    let bestLen = 0;
    Object.keys(row).forEach(col => {
      const c = norm(col);
      if (!c) return;
      const hit = targets.some(t => t === c || t.endsWith(c) || (!strict && c.endsWith(t)));
      if (hit && c.length > bestLen) {
        best = col;
        bestLen = c.length;
      }
    });
    return best;
  }
  
  /** when a popup field is cleared/typed-invalid — returns { fieldName: '' } for every dependent field */
  computeDependentClears(fields: DynamicField[], changedFieldName: string): Record<string, any> {
    const updates: Record<string, any> = {};
    fields
      .filter(f => f.dependsOn === changedFieldName)
      .forEach(f => { updates[f.fieldName] = ''; });
    return updates;
  }

  /** builds the metadata payload for injest/update — keyed by fieldName, skips empty values */
  buildMetadataPayload(fields: DynamicField[], values: Record<string, any> | undefined): Record<string, any> {
    const metadata: Record<string, any> = {};
    fields.forEach(f => {
      const value = values?.[f.fieldName];
      if (value !== undefined && value !== null && value !== '') {
        metadata[f.fieldName] = value;
      }
    });
    return metadata;
  }
}