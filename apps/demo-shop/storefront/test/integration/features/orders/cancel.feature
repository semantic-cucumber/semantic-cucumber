Feature: Cancelling an order

  Cancelling is asked for, then confirmed: it releases the stock and refunds the payment. orders refuses it
  once the order can no longer be cancelled.

  Background:
    Given the customer is signed in
    And orders shows "o-1001": 1 "desk-lamp" at "24.00", "CONFIRMED"
    And shipping has no parcel for "o-1001" yet

  Scenario: Cancelling asks for confirmation first
    When the customer opens the order "o-1001"
    And the customer starts cancelling the order
    Then a cancellation to confirm is shown

  Scenario: A confirmed cancellation cancels the order
    Given orders accepts the cancellation of "o-1001"
    When the customer cancels the order "o-1001"
    Then orders received the cancellation of "o-1001"
    And the order shows the status "Cancelled"
    And a success toast reads "Order cancelled"

  Scenario: An order that can no longer be cancelled is refused
    Given orders refuses the cancellation of "o-1001": it has shipped
    When the customer cancels the order "o-1001"
    Then the cancellation is refused
    And orders received the cancellation of "o-1001"
    And an error toast reads "This order can no longer be cancelled"
    And the order shows the status "Confirmed"

  Scenario: A cancellation that fails leaves the order as it was
    Given orders cannot cancel "o-1001"
    When the customer cancels the order "o-1001"
    Then orders received the cancellation of "o-1001"
    And an error toast reads "The order could not be cancelled, try again"
    And the order shows the status "Confirmed"
