Feature: Borrow a book

  A member borrows a book at the desk. The library records the loan, and lends a book to one
  member at a time. The loans live in SQLite, through an engine written outside semantic-cucumber.

  Background:
    Given Alice is a member

  Scenario: A book on the shelf is lent
    When Alice borrows "Dune"
    Then Alice receives 201
    And a loan of "Dune" is recorded for Alice

  Scenario: A book already lent cannot be borrowed
    Given "Dune" is already lent to Bob
    When Alice borrows "Dune"
    Then Alice receives 409
    And no loan is recorded

  Scenario: A visitor the desk does not recognise cannot borrow
    Given Alice is not recognised at the desk
    When Alice borrows "Dune"
    Then Alice receives 401
    And no loan is recorded
