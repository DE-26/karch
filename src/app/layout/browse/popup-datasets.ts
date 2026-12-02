export interface PopupDatasetItem {
  [key: string]: any;
}

export interface PopupDatasetConfig {
  items: PopupDatasetItem[];
  searchKeys: string[];      // keys checked when filtering (inline + modal)
  displayKey: string;        // shown as the inline autocomplete option text
  modal: {
    title: string;
    description: string;
    topLeftKey: string;       // e.g. 'code'
    badgeKey: string;         // e.g. 'retentionBadge'
    titleKey: string;         // e.g. 'title'
    descriptionKey: string;   // e.g. 'description'
    permBadgeValue?: string;  // value on badgeKey that gets the "perm" green styling
  };
}

export const POPUP_DATASETS: Record<string, PopupDatasetConfig> = {

  rdaClauses: {
    items: [
      {
        code: 'PNG-1-01',
        title: 'Financial Statements and Reports',
        description: 'Records documenting the financial position and performance of the organisation. Includes annual financial statements, audited accounts, management financial reports, and end-of-year financial summaries. Excludes transactional source records such as invoices and receipts.',
        retentionBadge: 'PERM',
        retentionPeriodText: 'Permanent'
      },
      {
        code: 'PNG-1-02',
        title: 'Accounts Payable Records',
        description: 'Records relating to payments made by the organisation, including supplier invoices, payment approvals, vouchers, and supporting correspondence. Excludes contracts and procurement records.',
        retentionBadge: '7 YEARS',
        retentionPeriodText: '7 years'
      },
      {
        code: 'PNG-1-03',
        title: 'Accounts Receivable Records',
        description: 'Records relating to revenue received by the organisation, including invoices issued to clients, receipts, statements, and payment confirmations, and related correspondence. Excludes pricing models and contractual agreements.',
        retentionBadge: '7 YEARS',
        retentionPeriodText: '7 years'
      },
      {
        code: 'PNG-1-04',
        title: 'Payroll and Remuneration Records',
        description: 'Records documenting employee remuneration, including payroll reports, pay slips, allowances, deductions, superannuation contributions, and salary-related correspondence. Excludes employee personnel files and employment contracts.',
        retentionBadge: '7 YEARS',
        retentionPeriodText: '7 years'
      },
      {
        code: 'PNG-1-05',
        title: 'Taxation and Statutory Returns',
        description: 'Records relating to statutory financial reporting and taxation obligations, including tax returns, regulatory submissions, and supporting working papers.',
        retentionBadge: '7 YEARS',
        retentionPeriodText: '7 years'
      },
      {
        code: 'PNG-6-01',
        title: 'Contracts and Agreements',
        description: 'Records documenting legally binding agreements entered into by the organisation. Includes contracts, agreements, memoranda of understanding, deeds, variations, extensions, and termination documentation. Excludes procurement evaluation records and routine contract administration correspondence.',
        retentionBadge: '7 YEARS',
        retentionPeriodText: '7 years'
      },
      {
        code: 'PNG-6-02',
        title: 'Legal Advice and Opinions',
        description: 'Records containing legal advice, opinions, and interpretations provided to the organisation, whether internally or by external legal counsel. Includes formal advice, written opinions, and legal briefing papers. Excludes general correspondence and routine legal administration.',
        retentionBadge: '10 YEARS',
        retentionPeriodText: '10 years'
      },
      {
        code: 'PNG-6-03',
        title: 'Litigation and Dispute Records',
        description: 'Records relating to actual or threatened legal proceedings and disputes. Includes pleadings, evidence, submissions, correspondence, settlement records, and court decisions. Excludes legal advice records not directly connected to a specific matter.',
        retentionBadge: '10 YEARS',
        retentionPeriodText: '10 years'
      },
      {
        code: 'PNG-6-04',
        title: 'Intellectual Property Records',
        description: 'Records documenting the ownership, protection, and management of intellectual property. Includes patents, trademarks, copyrights, licences, registrations, and related correspondence. Excludes commercial exploitation or marketing material.',
        retentionBadge: 'PERM',
        retentionPeriodText: 'Permanent'
      },
      {
        code: 'PNG-6-05',
        title: 'Legal Administrative and Routine Correspondence',
        description: 'Low-value administrative Legal records and routine correspondence that support day-to-day Legal operations.',
        retentionBadge: '7 YEARS',
        retentionPeriodText: '7 years'
      }
    ],
    searchKeys: ['code', 'title', 'description'],
    displayKey: 'code',
    modal: {
      title: 'PNG Common Admin RDA',
      description: 'Scroll to a clause, then select a code. All schedule text is read-only.',
      topLeftKey: 'code',
      badgeKey: 'retentionBadge',
      titleKey: 'title',
      descriptionKey: 'description',
      permBadgeValue: 'PERM'
    }
  }

};