import type { DocumentRecord } from "@/lib/types";

export const DEMO_DOCUMENT_TEXT = `ULTRON Creator Brand Partnership Agreement (Sample)

Page 1:
This Brand Partnership Agreement is entered into on December 1, 2026 between NovaTech Labs ("Sponsor") and Ultron Media ("Creator").
Campaign deliverables: 2 dedicated YouTube integrations (60-90 seconds each) and 1 YouTube Short.
Total compensation: $4,500 USD, payable 50% upon signing and 50% within 15 days of final video publication.

Page 2:
Timeline & Deadlines:
- Script draft due: December 10, 2026
- Rough cut review: December 18, 2026
- Final video publish deadline: December 24, 2026
Exclusivity: Creator agrees not to promote competing AI productivity hardware for 30 days following publication.
Contact: partnerships@novatech.example
`;

export function mockDocumentRecord(): DocumentRecord {
  const bytes = Buffer.from(DEMO_DOCUMENT_TEXT, "utf8");
  return {
    id: "demo-doc-1",
    name: "NovaTech-Sponsorship-Sample.txt",
    mime: "text/plain",
    sizeBytes: bytes.byteLength,
    storagePath: null,
    pages: 2,
    geminiFileUri: null,
    geminiFileExpiresAt: null,
    createdAt: new Date().toISOString(),
  };
}
