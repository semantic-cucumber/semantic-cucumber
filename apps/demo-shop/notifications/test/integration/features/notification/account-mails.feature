Feature: Write to the customer about their account

  notifications also listens to what customers announces: it welcomes a customer who just
  created an account, and confirms a deletion at the e-mail the account had, the only place
  that address is still known once the account is anonymized.

  @use-case:welcomeCustomer
  Scenario: A new customer is welcomed
    When customers announces that a customer registered:
      """
      { "customerId": "c-carol", "email": "carol@demo-shop.test", "name": "Carol" }
      """
    Then a welcome mail is sent to "carol@demo-shop.test"

  @use-case:confirmAccountDeletion
  Scenario: A deleted account is told its deletion
    When customers announces that an account was deleted:
      """
      { "customerId": "c-dave", "email": "dave@demo-shop.test" }
      """
    Then a mail confirming the deletion is sent to "dave@demo-shop.test"
