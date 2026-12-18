import assert from 'node:assert/strict';
import test from 'node:test';
import request from 'supertest';
import { aiFixture, geminiJson } from '../fixtures/ai.js';
import { parseTask, validateTask } from '../../src/modules/ai/ai-tasks.js';

const skills = { target: 'skills', baseRevision: 3, jobTitle: 'Web developer', experience: 'Viết kiểm thử', skills: ['Node.js'] };
const suggested = { skill: 'Playwright', reason: 'Phù hợp khi viết kiểm thử trình duyệt.' };
const translation = {
  target: 'translation', baseRevision: 4, sourceLang: 'vi', targetLang: 'en',
  fields: [{ id: 'f0', text: 'Hoàn thành [[K1234ab]] dự án.' }, { id: 'f4', text: 'Kỹ sư' }],
};
const output = [{ id: 'f4', text: 'Engineer' }, { id: 'f0', text: 'Completed [[K1234ab]] projects.' }];
const integration = { skip: !process.env.TEST_DATABASE_URL, timeout: 15000 };

test('skills need relevant context, reject excessive input and ignore normalized duplicates', () => {
  for (const changes of [
    { jobTitle: '', experience: ' ' }, { experience: 'x'.repeat(4001) }, { jobTitle: 'x'.repeat(257) },
    { skills: Array(100).fill('A') }, { skills: ['X'.repeat(161)] }, { email: 'private' },
  ]) assert.throws(() => parseTask('skills', { ...skills, ...changes }), { code: 'AI_INVALID_INPUT' });
  const assess = suggestions => validateTask(skills, JSON.stringify({ suggestions }));
  const existing = { ...suggested, skill: 'NODE JS' };
  assert.deepEqual(assess([existing, suggested, { ...suggested, skill: 'PlayWright' }]), { suggestions: [suggested] });
  for (const bad of [[], [existing], [{ ...suggested, skill: 'JS, React' }], [{ ...suggested, reason: '<img>' }]])
    assert.throws(() => assess(bad), { code: 'AI_INVALID_OUTPUT' });
});

test('translation rejects wrong languages, duplicate IDs, extra data and batches over size limits', () => {
  const batch = size => Array.from({length:size}, (_,i) => ({id:'f'+i, text:'Test'}));
  for (const changes of [
    { sourceLang: 'en' }, { targetLang: 'es' }, { fields: [] }, { fields: batch(81) },
    { fields: [translation.fields[0], translation.fields[0]] }, { company: 'private' },
    { fields: batch(2).map(row => ({...row,text:'a'.repeat(5001)})) }, { baseRevision: -1 },
  ]) assert.throws(() => parseTask('translate', { ...translation, ...changes }), { code:'AI_INVALID_INPUT' });
  assert.equal(parseTask('translate', { ...translation, fields: batch(80) }).fields.length, 80);
  assert.equal(parseTask('translate', { ...translation, fields: [{id:'a',text:'a'.repeat(10000)}] }).fields[0].text.length, 10000);
});

test('translation isolates missing, malformed, duplicate and unsafe fields without returning their text', () => {
  const assess = fields => validateTask(translation, JSON.stringify({fields}));
  assert.deepEqual(assess(output).fields, [...output].reverse());
  for (const bad of [
    [], [null, { id: 'other', text: 'unknown' }], [output[1], output[1]], [{...output[1],extra:true}],
    ...[null, 4, ' ', 'One project','[[K1234ab]] projects 98%', '[[K1234ab]][[K1234ab]]','[[K1234ab]]\ntest',
        '[[Kabcd]] projects', '<i>[[K1234ab]]</i>', '[[K1234ab]]คร', '[[K1234ab]]%', '[[K1234ab]][[Kxxx]]',
        '[[K1234ab]]\rnew line', '[[K1234ab]]\u2028new line',
    ].map(text => [{id:'f0',text}]),
  ]) {
    const [issue, valid] = assess([output[0], ...bad]).fields;
    assert.deepEqual(valid, output[0]);
    assert.deepEqual(Object.keys(issue).sort(), ['id', 'warning']);
    assert.equal(issue.id, 'f0');
    assert.ok(issue.warning);
  }
  for (const fields of [null, [], [{id:'unknown',text:'bad'}], Array(161).fill(output[0])])
    assert.throws(() => assess(fields), { code: 'AI_INVALID_OUTPUT' });
  assert.throws(() => validateTask(translation, '{'), { code: 'AI_INVALID_OUTPUT' });
});

test('translations permit reordering only within a line, preserving repeated terms, quantities and units', () => {
  const fields = [
    {id:'f1', text:'Dùng [[K0abc]] với [[K0def]] xử lý [[K1001]] hồ sơ.'},
    {id:'f2', text:'[[K0b]] và [[K0b]] đạt 25%.\nTăng 23.5% từ 2020.'},
  ];
  const assess = (first, second) => validateTask({...translation,fields},JSON.stringify({
    fields: [{id:'f2',text:second},{id:'f1',text:first}],
  })).fields;
  const first = 'Processed [[K1001]] files using [[K0def]] and [[K0abc]].';
  const second = 'Reached 25% for [[K0b]] and [[K0b]].\nSince 2020, up 23.5%.';
  assert.deepEqual(assess(first,second), [{id:'f1',text:first},{id:'f2',text:second}]);
  for (const bad of ['25','-25%','25‰','25% 25%','26%']) {
    assert.ok(assess(first,second.replace('25%',bad))[1].warning);
  }
  assert.ok(assess(first,second.replace('[[K0b]]',''))[1].warning);
  assert.ok(assess(first,second.replace('[[K0b]]','[[K0a]]'))[1].warning);
  assert.ok(assess(first,'[[K0b]] and [[K0b]] from 2020.\n25% and 23.5%.')[1].warning);
  assert.ok(assess(first.replace('[[K0abc]]','[[K0b]]'),second.replace('[[K0b]]','[[K0abc]]')).every(row=>row.warning));
});

test('tools require the signed-in workspace, limit outbound context and share accounting', integration, async t => {
  const calls = [];
  const { app, pool } = await aiFixture(t, async (url, options) => {
    const input = JSON.parse(JSON.parse(options.body).contents[0].parts[0].text);
    calls.push(input);
    if (input.fields) return geminiJson({ fields: calls.length === 2 ? [] :
      calls.length === 3 ? [{id:'f0', text:'Changed to 9000'}] : [output[1]] });
    return geminiJson({ suggestions:[suggested] });
  }, { dailyLimit:2, minuteLimit:10 });
  const user = request.agent(app);
  const csrf = async () => (await user.get('/api/v1/auth/csrf')).body.csrfToken;
  const registrationToken = await csrf();
  const {body:{user:{id}}} = await user.post('/api/v1/auth/register').set('X-CSRF-Token',registrationToken)
    .send({ name:'AI test',email:'tools@example.test',password:'Demo test password' }).expect(201);
  const token = await csrf();
  const post = (path, body, owner=id) => user.post('/api/v1/ai/'+path).set('X-CSRF-Token',token).set('X-Workspace-Account',owner).send(body);
  for (const [name,body] of [['skills',skills], ['translate',translation]]) {
    await request(app).post('/api/v1/ai/'+name).send(body).expect(401);
    await user.post('/api/v1/ai/'+name).send(body).expect(403);
    await post(name,body,'different').expect(409);
    await post(name,{...body,userId:id}).expect(400);
  }
  assert.equal(calls.length,0);
  const a=await post('skills',skills).expect(200).expect('Cache-Control','no-store');
  assert.equal(a.body.remainingUsage,1);
  assert.equal(a.body.baseRevision,3);
  assert.deepEqual(Object.keys(calls[0]).sort(),['experience','jobTitle','skills']);
  await post('translate',translation).expect(502);
  const rejected=await post('translate',translation).expect(200);
  assert.equal(rejected.body.remainingUsage,1);
  assert.ok(rejected.body.fields.every(row=>row.warning && !('text' in row)));
  const b=await post('translate',translation).expect(200);
  assert.equal(b.body.remainingUsage,0);
  assert.deepEqual(b.body.fields[0],output[1]);
  assert.ok(b.body.fields[1].warning);
  assert.deepEqual(Object.keys(calls[2]).sort(),['fields','sourceLang','targetLang']);
  await post('skills',skills).expect(429);
  const {rows}=await pool.query('SELECT * FROM ai_usage_logs ORDER BY created_at');
  assert.deepEqual(rows.map(r=>r.feature),['suggest_skills','translate_cv','translate_cv','translate_cv']);
  assert.deepEqual(rows.map(r=>r.status),['success','failed','failed','success']);
  for (const value of [skills.experience,suggested.reason,translation.fields[0].text,'Changed to 9000','fixture-only'])
    assert.ok(!JSON.stringify(rows).includes(value));
});
