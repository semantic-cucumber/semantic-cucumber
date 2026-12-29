Feature: A response is read by its type, its headers kept

  Background:
    Given Ada is a client

  Scenario: Every Set-Cookie of a response is kept
    When Ada reads the preferences
    Then Ada receives 200
    And Ada is given the cookies:
      | cookie                                   |
      | session=bench-session; Path=/; HttpOnly  |
      | theme=dark; Path=/                       |

  Scenario: A CSV is read as text
    When Ada exports the orders
    Then Ada receives 200
    And Ada is given the text "sku,quantity\nKB-01,2\n"

  Scenario: A PDF is read as bytes, its binary line intact
    When Ada downloads the invoice
    Then Ada receives 200
    And Ada is given 21 bytes starting with "%PDF-1.4"
    And the bytes 9 to 13 of the invoice Ada is given are "25 E2 E3 CF D3"

  Scenario: A redirect is read as itself
    When Ada asks for the latest export
    Then Ada receives 302
    And Ada is sent to "/exports/orders.csv"
