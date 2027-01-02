import type { LinkRow, Section } from '../archive.service';

export function inverseError(value?:string|null):string {
  if(!value)return '';
  if(/[\p{Cc}\u2028\u2029]/u.test(value))return 'Use a single line without control characters.';
  return Array.from(value.trim()).length>128?'Use at most 128 characters.':'';
}

export function relationshipLabel(link:LinkRow,incoming:boolean,other:string,links:Section[],table=false){
  const name=link.InverseRelation?.trim();
  if(incoming && name){
    const ambiguous=links.some(({link:l})=>l && l.Id!==link.Id && l.TargetId===link.TargetId &&
      l.SourceId===link.SourceId && l.InverseRelation?.trim()===name);
    return name+' · '+other+(ambiguous?' (#'+link.Id+')':'');
  }
  if(table){
    if(link.Relation==='created-by')return incoming?'Created '+other:'Created by';
    return incoming?other+' ('+link.Relation+')':link.Relation+' '+other;
  }
  return (incoming?'From ':'To ')+other+' · '+link.Relation;
}
