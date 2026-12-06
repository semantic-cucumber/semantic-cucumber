@use-case:tellParcelLeft
Feature: Tell the customer live how their parcel goes

  A customer who has the shop open hears at once when their parcel leaves and when it arrives:
  notifications relays what shipping announces on the customer's live channel, opened with their
  token. Grace keeps hers open for the whole suite; another customer's parcel never reaches it,
  nor a parcel she muted on it.

  Scenario: A parcel handed over to the carrier is told live to its customer
    When shipping announces that an order is shipped:
      """
      { "orderId": "o-20", "customer": "grace@demo-shop.test", "trackingNumber": "TRK-20" }
      """
    Then Grace hears live that the order "o-20" left with "TRK-20"

  @use-case:tellParcelDelivered
  Scenario: A delivered parcel is told live to its customer
    When shipping announces that an order is delivered:
      """
      { "orderId": "o-21", "customer": "grace@demo-shop.test" }
      """
    Then Grace hears live that the order "o-21" was delivered

  Scenario: Another customer's parcel is not told on Grace's channel
    When shipping announces that an order is shipped:
      """
      { "orderId": "o-22", "customer": "heidi@demo-shop.test", "trackingNumber": "TRK-22" }
      """
    Then Grace hears nothing live about the order "o-22"

  Scenario: A parcel the customer muted is no longer told on her channel
    Given Grace muted the live news of the order "o-23"
    When shipping announces that an order is shipped:
      """
      { "orderId": "o-23", "customer": "grace@demo-shop.test", "trackingNumber": "TRK-23" }
      """
    Then Grace hears nothing live about the order "o-23"
