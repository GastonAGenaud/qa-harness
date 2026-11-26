<!-- QA_ANALYSIS_MD_v1 -->

# Structured QA Analysis

## 1. Metadata
| Field | Value |
|---|---|
| ticket | DEMO-101 |
| project_name | Acme Shop |
| domain_module | Sign in |
| version | 1.0 |
| environment_hint | QA |
| final_status | ANALYZED |

## 2. Executive Summary
- Scope analyzed: sign in with email and password, and lockout after failed attempts.
- Critical points: the ticket does not define the exact text of the lockout message.
- Blockers: none.

## 3. Functional Requirements (RF)
| id | title | description | priority | source_refs |
|---|---|---|---|---|
| RF-001 | Sign in with valid credentials | The customer signs in with email and password and reaches the account home. | MUST | [DEMO-101 | confidence=0.95 | excerpt="The smoke scenario Successful sign in must keep passing"] |
| RF-002 | Lockout after failed attempts | The account locks for 15 minutes after the 3rd consecutive wrong password. | MUST | [DEMO-101 | confidence=0.90 | excerpt="After the 3rd consecutive wrong password, the account is locked for 15 minutes"] |

## 4. Non-Functional Requirements (NFR)
| id | category | title | description | priority | source_refs |
|---|---|---|---|---|---|
| N/A | | | | | |

## 5. Acceptance Criteria (AC)
| id | related_rf_ids | statement | source_refs |
|---|---|---|---|
| AC-001 | RF-001 | With valid credentials the account home is shown. | [DEMO-101 | confidence=0.95 | excerpt="Successful sign in must keep passing"] |
| AC-002 | RF-002 | On the 3rd failed attempt the lockout is reported. | [DEMO-101 | confidence=0.85 | excerpt="the message says when it unlocks"] |

## 6. Business Rules / Validations (BR)
| id | related_rf_ids | rule | source_refs |
|---|---|---|---|
| BR-001 | RF-002 | The attempt counter goes back to zero after a successful sign in. | [DEMO-101 criterion 3 | confidence=0.80 | excerpt="A successful sign-in before the 3rd failure resets the counter"] |

## 7. Entities and Data (ENT)
| id | entity_or_field | type_format | constraints | states_catalogs | related_rf_ids | source_refs |
|---|---|---|---|---|---|---|
| ENT-001 | account | record | email and password required | active, locked | RF-001, RF-002 | [DEMO-101 | confidence=0.80 | excerpt="the account is locked for 15 minutes"] |

## 8. Flows (FLW)
| id | name | type | preconditions | steps | postconditions | related_rf_ids | source_refs |
|---|---|---|---|---|---|---|---|
| FLW-001 | Successful sign in | happy | active account | enter email and password, confirm | session started | RF-001 | [DEMO-101 | confidence=0.90 | excerpt="Successful sign in"] |

## 9. Test Scenarios (SCN) — High Level
| id | related_rf_ids | type | given | when | then | test_data_notes | source_refs |
|---|---|---|---|---|---|---|---|
| SCN-001 | RF-001 | positive | an active account | signs in with valid credentials | sees the account home | {active_user} | [DEMO-101 | confidence=0.95 | excerpt="Successful sign in must keep passing"] |
| SCN-002 | RF-002 | negative | an active account | enters a wrong password three times in a row | the account is locked | {active_user}, {invalid_password} | [DEMO-101 | confidence=0.90 | excerpt="After the 3rd consecutive wrong password, the account is locked"] |
| SCN-003 | RF-002 | edge | two previous failed attempts | signs in with the correct password | the counter goes back to zero | {active_user} | [DEMO-101 criterion 3 | confidence=0.80 | excerpt="resets the counter"] |

## 10. Risks (RSK)
| id | risk | impact | likelihood | mitigation_notes | related_ids | source_refs |
|---|---|---|---|---|---|---|
| RSK-001 | Lockout cases use up test users | medium | high | request one user per run | RF-002 | N/A |

## 11. Dependencies (DEP)
| id | dependency | type | why_it_matters | related_ids | source_refs |
|---|---|---|---|---|---|
| DEP-001 | Account unlock service | data | without it the case cannot be repeated | RF-002 | N/A |

## 12. Gaps / Refinement Questions (GAP)
| id | severity | question | reason | impacted_requirement_ids | evidence |
|---|---|---|---|---|---|
| GAP-001 | MINOR | What is the exact text of the lockout message? | The ticket says "the message says when it unlocks" without the literal text. | RF-002 | N/A |

## 13. Existing automated coverage
| related_ids | existing case or scenario | file:line | status (current, outdated, disabled) |
|---|---|---|---|
| RF-001 | Successful sign in | features/sign-in.feature:4 | current |
| RF-002 | Account locks after repeated failures | features/sign-in.feature:9 | outdated (MAX_ATTEMPTS is 5 in src/auth.js:2) |

<!-- END_QA_ANALYSIS_MD_v1 -->
