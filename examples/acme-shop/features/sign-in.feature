Feature: Sign in to Acme Shop

  @smoke
  Scenario: Successful sign in
    Given an active customer
    When they sign in with valid credentials
    Then they see their account home

  Scenario: Account locks after repeated failures
    Given an active customer
    When they enter a wrong password 3 times
    Then the account is locked for 15 minutes
    And they see how to unlock it
