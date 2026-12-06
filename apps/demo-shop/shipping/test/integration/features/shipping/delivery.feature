Feature: Learn that a parcel is delivered

  The carrier calls back when it delivers a parcel, presenting the token agreed with it.
  shipping marks the shipment delivered and announces it. A call without that token changes
  nothing.

  Background:
    Given a shipment "s-2" of the order "o-2" for "alice@demo-shop.test" is "HANDED_OVER" in "Paris" with "TRK-2"

  Scenario: The carrier reports a parcel delivered
    When the carrier reports the parcel "TRK-2" delivered
    Then the carrier receives 200
    And the shipment "s-2" goes from "HANDED_OVER" to "DELIVERED"
    And shipping announces that the order "o-2" is delivered

  Scenario: A call without the carrier's token changes nothing
    Given the carrier presents no token
    When the carrier reports the parcel "TRK-2" delivered
    Then the carrier receives 401
    And no shipment is changed
