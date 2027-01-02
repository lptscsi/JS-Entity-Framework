export interface Fixture {
  profile: string;
  runId: string;
  business: boolean;
  contract: string;
  firstCase: string;
  secondCase: string;
}

export interface Scenario {
  business?: boolean;
  title: string;
  start: 'firstCase' | 'contract' | 'schema' | 'worker';
  steps: string;
  repeat: string;
}

export const scenarios: Scenario[] = [
  {
    title:'Recover a projection',start:'worker',business:true,
    steps:'As Administrator in Development with a batch delay, choose Repair projection on Договор, pause after 500 records, restart the isolated API and resume. Checkpoint advances and the active generation changes once.',
    repeat:'Wait for Idle and start another repair.'
  },
  {
    title:'Publish and correct',start:'schema',business:true,
    steps:'As Administrator edit Дело and add a required text field without a default. Review the timeline, acknowledge the affected count and publish. Enter the missing value for a case in Needs upgrade.',
    repeat:'Reset Business to return to the original form.'
  },
  {
    title:'Inspect a batch',start:'contract',
    steps:'Enable Inspector in Development and use Editor or higher. Clear the search, select two records and choose Batch & export. Preview a new title and confirm Edit. Inspect Changes and Events for the two-row save.',
    repeat:'Refresh and choose different records or reset the fixture.'
  },
  {
    title: 'Replace and restore a file', start: 'contract', business:true,
    steps: 'On Business, open File for D-2027-002. Replace the sample PDF with a text file. In History compare with revision 1, then view and restore revision 1. Both cases should show the original PDF.',
    repeat: 'Replace again or reset Business to start with a clean history.'
  },
  {
    title: 'Search across types', start: 'contract',
    steps: 'In Advanced search choose All visible types. Enter D-2027-002 and choose Договор. Open the match to see its two parent cases.',
    repeat: 'Clear the search and run it again.'
  },
  {
    title: 'Follow a shared contract', start: 'firstCase',
    steps: 'From A-01 choose contains, then D-2027-002. Contained in shows both A-01 and A-2027-002. Edit the title to see the same change through either case.',
    repeat: 'Start again to return to A-01.'
  },
  {
    title: 'Try a two-tab conflict', start: 'contract',
    steps: 'Open this exercise in two tabs. Edit D-2027-002 in both before saving. Save the first, then the second. The second tab asks you to review the conflict.',
    repeat: 'Cancel the remaining edit and refresh both tabs.'
  },
  {
    title: 'Preview a schema change', start: 'schema',
    steps: 'With no pending contract draft, edit the contract definition. Rename Title and save a draft. Review the affected records before publishing.',
    repeat: 'Discard the draft to repeat.'
  }
];
