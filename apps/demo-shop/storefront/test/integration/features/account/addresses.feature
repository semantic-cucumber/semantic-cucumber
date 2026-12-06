Feature: The customer's addresses

  The account lists the addresses customers keeps, the default one first among equals: it is where shipping
  delivers. A new address is added from a dialog, validated with Enter; another address can become the default.

  Background:
    Given the customer is signed in
    And customers knows the addresses of the customer:
      | id  | line             | postal code | city  | preference |
      | a-1 | 12 rue des Lilas | 75011       | Paris | DEFAULT    |
      | a-2 | 3 quai du Port   | 13002       | Marseille | OTHER  |

  Scenario: The account lists the addresses
    When the customer opens their account
    Then the account lists:
      | address                           | preference |
      | 12 rue des Lilas, 75011 Paris     | Default    |
      | 3 quai du Port, 13002 Marseille   | Other      |

  Scenario: Adding an address, validated with Enter
    Given customers accepts a new address as "a-3"
    When the customer adds the address "8 rue Neuve", "69001" "Lyon"
    Then customers received the address "8 rue Neuve", "69001" "Lyon"
    And the address dialog is closed
    And the account lists:
      | address                 | preference |
      | 8 rue Neuve, 69001 Lyon | Other      |
    And a success toast reads "Address added"

  Scenario: Another address becomes the default
    Given customers accepts "a-2" as the default address
    When the customer makes "3 quai du Port, 13002 Marseille" their default address
    Then customers received "a-2" as the default address
    And the account lists:
      | address                         | preference |
      | 3 quai du Port, 13002 Marseille | Default    |
      | 12 rue des Lilas, 75011 Paris   | Other      |
    And a success toast reads "Default address changed"
