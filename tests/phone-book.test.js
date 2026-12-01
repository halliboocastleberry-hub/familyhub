import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePhone,formatPhone,formatPhoneInput,initials} from '../public/phone-book.js';
test('phone formatting and validation',()=>{
 assert.equal(normalizePhone('(404) 555-0123'),'+14045550123');
 assert.equal(normalizePhone('+1 404 555 0123'),'+14045550123');
 assert.equal(formatPhone('+14045550123'),'(404) 555-0123');
 assert.equal(formatPhoneInput('4045550'),'(404) 555-0');
 for(const n of ['404555012','4041550123','1045550123','+1404555012','abc4045550123','40455501234'])assert.equal(normalizePhone(n),null);
 assert.equal(normalizePhone(''),'');
 assert.equal(normalizePhone('+44 20 7946 0958'),'+442079460958');
 assert.equal(formatPhone('123'),'123');
 assert.equal(initials('Example Person'),'EP');
});
