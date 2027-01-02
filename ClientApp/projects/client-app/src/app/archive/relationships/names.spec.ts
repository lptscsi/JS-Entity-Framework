import { inverseError, relationshipLabel } from './names';
import { LinkRow, Section } from '../archive.service';

describe('Directional relationship names',()=>{
  const link={Id:2,SourceId:2,TargetId:3,Relation:'References'} as LinkRow;
  it('keeps canonical and fallback wording on older servers',()=>{
    expect(relationshipLabel(link,true,'Case',[])).toBe('From Case · References');
    expect(relationshipLabel(link,true,'Case',[],true)).toBe('Case (References)');
    const creator={...link,Relation:'created-by'} as LinkRow;
    expect(relationshipLabel(creator,false,'User',[],true)).toBe('Created by');
    expect(relationshipLabel(creator,true,'Case',[],true)).toBe('Created Case');
  });
  it('keeps symmetric links distinct by direction and disambiguates parallel labels',()=>{
    const named={...link,InverseRelation:'References'} as LinkRow;
    expect(relationshipLabel(named,false,'Case',[])).toBe('To Case · References');
    expect(relationshipLabel(named,true,'Case',[])).toBe('References · Case');
    const parallel=[{link:{...named,Id:9,Relation:'Second'}}] as Section[];
    expect(relationshipLabel(named,true,'Case',parallel)).toContain('#2');
  });
  it('rejects control characters and counts supplementary characters once',()=>{
    const label='\u{1F517}'.repeat(128);
    expect(inverseError(label)).toBe('');
    expect(inverseError(label+'a')).toBeTruthy();
    expect(inverseError('a\nb')).toBeTruthy();
  });
});
