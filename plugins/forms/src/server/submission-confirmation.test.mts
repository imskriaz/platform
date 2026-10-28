import assert from 'node:assert/strict';
import test from 'node:test';
import { createFieldDefinition, createFieldGroupDefinition } from '@platform/field';
import { submissionConfirmation } from './submission-confirmation.ts';
import { submissionRequestFingerprint } from './submission-receipts.ts';
import { InvalidStoredFormError } from './errors.ts';
import type { FormDefinition, NormalizedFormAnswer, SubmitFormInput } from './types.ts';

const form = { id: '7', name: 'Survey', confirmation_message: 'Default {{ form.name }}', schema: { groups: [createFieldGroupDefinition({ key: 'page', label: 'Page', fields: ['name', 'amount', 'active', 'tags'].map((key) => createFieldDefinition({ key, label: key })) })] } } as FormDefinition;
const text = (value: string, occurrencePath: string[] = []): NormalizedFormAnswer => ({ fieldId: '11', fieldKey: 'name', occurrencePath, valueKind: 'text', valueText: value, valueInteger: null, valueDecimal: null, valueBoolean: null, valueTimestamp: null, valueJson: null });

test('server confirmation uses accepted values, first matching rule and deterministic occurrence aggregation', () => {
  const configured = { ...form, confirmations: [
    { key: 'all', name: 'All', match: 'all' as const, conditions: [{field_key:'name',operator:'contains' as const,value:'Accepted'}], confirmation: {type:'redirect' as const,url:'https://example.test/accepted',message:'{{ field("name") }}'} },
    { key: 'any', name: 'Any', match: 'any' as const, conditions: [{field_key:'name',operator:'is_not_empty' as const}], confirmation: {type:'page' as const,page:'/accepted',message:'Later'} },
  ] };
  assert.deepEqual(submissionConfirmation(configured,[text('Literal {{ form.id }}',['b']),text('Accepted',['a'])]),{type:'redirect',url:'https://example.test/accepted',message:'Accepted, Literal {{ form.id }}'});
  assert.deepEqual(submissionConfirmation(configured,[text('Other')]),{type:'page',page:'/accepted',message:'Later'});
  assert.deepEqual(submissionConfirmation(configured,[]),{type:'message',message:'Default Survey'});
});

test('confirmation conditions share exact large integers, booleans and collections with notifications', () => {
  const configured = { ...form, confirmations: [{key:'typed',name:'Typed',match:'all' as const,conditions:[
    {field_key:'amount',operator:'equals' as const,value:'9007199254740993'},
    {field_key:'active',operator:'equals' as const,value:'false'},
    {field_key:'tags',operator:'contains' as const,value:'member'},
  ],confirmation:{type:'message' as const,message:'{{ field("amount") }} {{ field("active") }} {{ field("tags") }}'}}] };
  const base=text('');
  const answers:NormalizedFormAnswer[]=[{...base,fieldKey:'amount',valueText:null,valueKind:'integer',valueInteger:'9007199254740993'}, {...base,fieldKey:'active',valueText:null,valueKind:'boolean',valueBoolean:false}, {...base,fieldKey:'tags',valueText:null,valueKind:'json',valueJson:['member','alumni']}];
  assert.equal(submissionConfirmation(configured,answers).message,'9007199254740993 false member, alumni');
});

test('frozen confirmation permits empty rendered content and rejects unsafe destinations, stale fields and expansion', () => {
  assert.equal(submissionConfirmation({...form,confirmation:{type:'message',message:'{{ field("name") }}'}},[]).message,'');
  for(const confirmation of [{type:'redirect',message:'Unsafe',url:'javascript:alert(1)'},{type:'page',message:'Unsafe',page:'//other.test'}, {type:'message',message:'{{ field("missing") }}'}]) {
    assert.throws(()=>submissionConfirmation({...form,confirmation:confirmation as FormDefinition['confirmation']},[text('accepted')]),InvalidStoredFormError);
  }
  assert.throws(()=>submissionConfirmation({...form,confirmation:{type:'message',message:'{{ field("name") }}{{ field("name") }}'}},[text('x'.repeat(2001))]),InvalidStoredFormError);
});

test('original request fingerprints canonicalize answer/object order while retaining revision, values and occurrences', () => {
  const first:SubmitFormInput={revision:'A'.repeat(43),answers:[{field_key:'name',occurrence_path:[],value:{a:1,b:{x:true,y:false}}},{field_key:'tags',occurrence_path:['one'],value:['a','b']}]};
  const reordered:SubmitFormInput={...first,answers:[first.answers[1]!,{...first.answers[0]!,value:{b:{y:false,x:true},a:1}}]};
  assert.equal(submissionRequestFingerprint(first),submissionRequestFingerprint(reordered));
  for(const changed of [{...first,revision:'B'.repeat(43)},{...first,answers:[{...first.answers[1]!,occurrence_path:['two']}]},{...first,answers:[{...first.answers[1]!,value:['b','a']}]}]) assert.notEqual(submissionRequestFingerprint(first),submissionRequestFingerprint(changed));
});
