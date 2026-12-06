Feature: Track a parcel

  A customer follows the parcel of their order: its status and the carrier's tracking number.
  The order of someone else answers like an unknown one.

  Background:
    Given the parcel of the order "o-2" of "Alice" left with "TRK-2"

  Scenario: A customer tracks the parcel of their order
    Given Alice is a customer
    When Alice tracks the parcel of the order "o-2"
    Then Alice receives 200
    And Alice is shown the tracking number "TRK-2"

  Scenario: A customer cannot track the parcel of someone else
    Given Bob is a customer
    When Bob tracks the parcel of the order "o-2"
    Then Bob receives 404
