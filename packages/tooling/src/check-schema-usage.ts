#!/usr/bin/env node
/**
 * packages/tooling/src/check-schema-usage.ts — Static reconciliation gate for undeclared database fields.
 * Distilled from production infrastructure gates in Stellmeet and Wildseen.
 */
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface SchemaViolation {
  file: string;
  line: number;
  ruleId: 'SCHEMA-01-UNDECLARED-FIELD';
  fieldName: string;
  remediation: string;
}

const SYSTEM_FIELDS = new Set([
  '$id',
  '$createdAt',
  '$updatedAt',
  '$permissions',
  '$collectionId',
  '$databaseId',
]);

/**
 * Scan all Query.<op>('fieldName', ...) calls in source code against the declared attributes in manifest.ts.
 */
export function verifySchemaUsageInSource(
  filePath: string,
  sourceCode: string,
  declaredAttributesSet: Set<string>,
): SchemaViolation[] {
  const violations: SchemaViolation[] = [];
  const queryPattern = /Query\.(?:equal|notEqual|lessThan|lessThanEqual|greaterThan|greaterThanEqual|search|isNull|isNotNull|orderAsc|orderDesc)\(\s*['"]([^'"]+)['"]/g;

  let match: RegExpExecArray | null;
  while ((match = queryPattern.exec(sourceCode)) !== null) {
    const fieldName = match[1];
    if (!SYSTEM_FIELDS.has(fieldName) && !declaredAttributesSet.has(fieldName)) {
      const line = sourceCode.slice(0, match.index).split('\n').length;
      violations.push({
        file: filePath,
        line,
        ruleId: 'SCHEMA-01-UNDECLARED-FIELD',
        fieldName,
        remediation: `Field "${fieldName}" is not declared in apps/server/src/manifest.ts. Register the attribute and matching index in manifest.ts and run your schema diff command (e.g. schema:plan), or fix the typo.`,
      });
    }
  }
  return violations;
}

const isMain = Boolean(
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url),
);

if (isMain) {
  const manifestFields = new Set(['userId', 'scientificName', 'commonName', 'city', 'confidence', 'rarity']);
  const testCode = `
    const validQuery = [Query.equal('city', 'Shenzhen'), Query.orderDesc('$createdAt')];
    const brokenQuery = [Query.equal('location_city_name', 'Shenzhen')]; // undeclared field
  `;
  const issues = verifySchemaUsageInSource('queryMapPins.ts', testCode, manifestFields);
  if (issues.length !== 1 || issues[0].fieldName !== 'location_city_name') {
    console.error('[FAIL] check-schema-usage self-test mismatch:', issues);
    process.exit(1);
  }
  console.log('[PASS] check-schema-usage.ts self-test passed: blocked undeclared field "location_city_name".');
}
