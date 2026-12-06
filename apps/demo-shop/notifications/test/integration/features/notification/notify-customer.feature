@use-case:mailOrderConfirmation
Feature: Tell the customer how their order goes

  notifications listens to what inventory and shipping announce and mails the customer: a
  confirmation when the stock of the order is reserved, a notice when the order has to wait
  for stock, the tracking number once the parcel is with the carrier.
  An announcement it cannot attribute to a customer is ignored, and one already mailed is
  not mailed again: the broker may deliver the same announcement twice.

  Scenario: A confirmed order is mailed to the customer
    When inventory announces that an order is confirmed:
      """
      { "orderId": "o-1", "customer": "alice@demo-shop.test", "sku": "mug-blue", "quantity": 2 }
      """
    Then an order confirmation mail for the order "o-1" is sent to "alice@demo-shop.test"
    And the confirmation of the order "o-1" is remembered as mailed to "alice@demo-shop.test"

  @use-case:tellOrderAwaitsStock
  Scenario: A stock shortage tells the customer the order awaits stock
    When inventory announces a stock shortage:
      """
      { "orderId": "o-2", "customer": "bob@demo-shop.test", "sku": "mug-red", "requested": 3, "available": 1 }
      """
    Then an awaiting-stock mail for the order "o-2" is sent to "bob@demo-shop.test"

  @use-case:mailParcelLeft
  Scenario: A parcel handed over to the carrier is mailed with its tracking number
    When shipping announces that an order is shipped:
      """
      { "orderId": "o-5", "customer": "dave@demo-shop.test", "trackingNumber": "TRK-5" }
      """
    Then a mail telling the parcel of the order "o-5" left is sent to "dave@demo-shop.test" with "TRK-5"

  Scenario: A confirmation without customer is ignored
    When inventory announces that an order is confirmed:
      """
      { "orderId": "o-3", "sku": "mug-blue", "quantity": 1 }
      """
    Then no mail is sent about the order "o-3"

  Scenario: An announcement delivered again is not mailed twice
    Given the confirmation of the order "o-4" was already mailed to "carol@demo-shop.test"
    When inventory announces that an order is confirmed:
      """
      { "orderId": "o-4", "customer": "carol@demo-shop.test", "sku": "mug-blue", "quantity": 1 }
      """
    Then no mail is sent about the order "o-4"
