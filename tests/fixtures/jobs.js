'use strict';
// Behaviour of the free rules as they were before preferences existed (author's defaults).

const isoDaysAgo = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

const LEGACY_CASES = [
  { name: 'worldwide', job: { title: 'DevOps Engineer', location: 'Worldwide' }, skip: false },
  { name: 'senior', job: { title: 'Senior DevOps Engineer', location: 'Worldwide' }, skip: true },
  { name: 'other-role', job: { title: 'Frontend Developer', location: 'Worldwide' }, skip: true },
  { name: 'usa', job: { title: 'Platform Engineer', location: 'USA' }, skip: true },
  { name: 'usa-or-ww', job: { title: 'Platform Engineer', location: 'USA or Worldwide' }, skip: false },
  { name: 'onsite', job: { title: 'SRE', location: 'Limassol, Cyprus (On-site)' }, skip: true },
  { name: 'priority', job: { title: 'Site Reliability Engineer', location: 'Nicosia, Cyprus' }, skip: false },
  { name: 'maybe', job: { title: 'MLOps Engineer', location: 'Europe' }, skip: false },
  { name: 'desc-allow', job: { title: 'Cloud Engineer', location: 'Toronto, Ontario', description: 'We hire anywhere in EMEA' }, skip: false },
  { name: 'desc-none', job: { title: 'Cloud Engineer', location: 'Toronto, Ontario', description: 'Office based role' }, skip: true },
  { name: 'old', job: { title: 'DevOps Engineer', location: 'Remote', posted: isoDaysAgo(10) }, skip: true },
  { name: 'lead', job: { title: 'Lead SRE', location: 'EMEA' }, skip: true },
  { name: 'junior', job: { title: 'Junior Platform Engineer', location: 'Azerbaijan' }, skip: true },
  { name: 'no-loc', job: { title: 'Kubernetes Engineer', location: '' }, skip: false },
  { name: 'india', job: { title: 'DevOps Engineer', location: 'India' }, skip: true },
];

module.exports = { LEGACY_CASES, isoDaysAgo };
