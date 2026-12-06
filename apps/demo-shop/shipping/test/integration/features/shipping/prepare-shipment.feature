@use-case:prepareShipment
Feature: Prepare the shipment of a confirmed order

  When inventory confirms an order, shipping creates its shipment, to the customer's default
  address asked of customers. A customer without address gets a shipment missing one;
  customers unavailable leaves it awaiting one, to be asked again rather than lost. The broker
  may deliver a confirmation twice: an order is shipped once.

  Scenario: A confirmed order gets a shipment to prepare
    Given customers delivers "alice@demo-shop.test" in "Paris"
    When inventory announces that the order "o-1" of "alice@demo-shop.test" is confirmed
    Then a shipment of the order "o-1" is created "TO_PREPARE" to "Paris"
    And the shipment of the order "o-1" awaits its label

  Scenario: A confirmation delivered twice ships the order once
    Given customers delivers "alice@demo-shop.test" in "Paris"
    And a shipment "s-1" of the order "o-1" for "alice@demo-shop.test" is "TO_PREPARE" in "Paris"
    When inventory announces that the order "o-1" of "alice@demo-shop.test" is confirmed
    Then no shipment is created

  Scenario: A customer without address gets a shipment missing one
    Given customers knows no address for "bob@demo-shop.test"
    When inventory announces that the order "o-2" of "bob@demo-shop.test" is confirmed
    Then a shipment of the order "o-2" is created "MISSING_ADDRESS"

  Scenario: When the address cannot be read, the shipment awaits it
    Given customers is unavailable
    When inventory announces that the order "o-3" of "carol@demo-shop.test" is confirmed
    Then a shipment of the order "o-3" is created "AWAITING_ADDRESS"
