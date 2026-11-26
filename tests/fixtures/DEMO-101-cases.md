<!-- QA_TESTSUITE_SHEETS_MD_v1 -->

## [SHEET] Test Cases
| suite_id | tc_id | title | type | priority | preconditions | test_data | step_no | action | expected | trace_rf_ids | trace_br_ids | trace_scn_ids | placeholders | source_refs | automatable |
|---|---|---|---|---|---|---|---:|---|---|---|---|---|---|---|---|
| TS-001 | TC-001 | Sign in with valid credentials shows the account home | POSITIVE | MUST | active account | {active_user}, {valid_password} | 1 | Enter the email and the password | The fields accept the values | RF-001 | | SCN-001 | | [DEMO-101 | confidence=0.95 | excerpt="Successful sign in must keep passing"] | already exists (features/sign-in.feature:4) |
| TS-001 | TC-001 | Sign in with valid credentials shows the account home | POSITIVE | MUST | active account | {active_user}, {valid_password} | 2 | Confirm the sign in | The account home is shown | RF-001 | | SCN-001 | | [DEMO-101 | confidence=0.95 | excerpt="Successful sign in must keep passing"] | already exists (features/sign-in.feature:4) |
| TS-001 | TC-002 | Third failed attempt locks the account | NEGATIVE | MUST | active account with no failed attempts | {active_user}, {invalid_password} | 1 | Try to sign in with a wrong password three times | The account is reported as locked | RF-002 | | SCN-002 | field=lockout_message \| reason=the analysis does not define the literal text (GAP-001) | [DEMO-101 | confidence=0.90 | excerpt="After the 3rd consecutive wrong password, the account is locked"] | yes |
| TS-001 | TC-003 | A successful sign in resets the attempt counter | EDGE | MUST | active account with two failed attempts | {active_user}, {valid_password}, {invalid_password} | 1 | Sign in with the correct password | The account home is shown | RF-002 | BR-001 | SCN-003 | | [DEMO-101 criterion 3 | confidence=0.80 | excerpt="resets the counter"] | yes |
| TS-001 | TC-003 | A successful sign in resets the attempt counter | EDGE | MUST | active account with two failed attempts | {active_user}, {valid_password}, {invalid_password} | 2 | Try two sign ins with a wrong password in a new session | The account stays active | RF-002 | BR-001 | SCN-003 | | [DEMO-101 criterion 3 | confidence=0.80 | excerpt="resets the counter"] | yes |

## [SHEET] RTM
| rf_id | rf_title | priority | covered_by_tc_ids | coverage_status | blocking_gap_ids | source_refs |
|---|---|---|---|---|---|---|
| RF-001 | Sign in with valid credentials | MUST | TC-001 | COVERED | | [DEMO-101 | confidence=0.95 | excerpt="Successful sign in"] |
| RF-002 | Lockout after failed attempts | MUST | TC-002, TC-003 | PARTIAL | GAP-001 | [DEMO-101 | confidence=0.90 | excerpt="After the 3rd consecutive wrong password, the account is locked"] |

## [SHEET] Coverage Summary
| metric | value |
|---|---|
| suite_id | TS-001 |
| project_name | Acme Shop |
| domain_module | Sign in |
| m2_final_status | ANALYZED |
| rf_total | 2 |
| rf_covered | 1 |
| rf_partial | 1 |
| rf_not_covered | 0 |
| total_tc | 3 |
| tc_positive | 1 |
| tc_negative | 1 |
| tc_edge | 1 |
| pending_placeholders | 1 |
| blocking_gaps | 0 |
| notes | RF-002 partial: the literal text of the lockout message is missing (GAP-001). |

## [SHEET] Blocking Gaps
| gap_id | severity | description | impacted_rf_ids | impacted_tc_ids | evidence |
|---|---|---|---|---|---|
| N/A | | | | | |

<!-- END_QA_TESTSUITE_SHEETS_MD_v1 -->
