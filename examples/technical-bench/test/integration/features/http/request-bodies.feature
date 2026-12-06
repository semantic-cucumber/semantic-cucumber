Feature: A request body is sent by its type

  Background:
    Given Ada is a client

  Scenario: A text body sent with its Content-Type arrives as is
    When Ada imports the CSV "sku,quantity\nKB-02,5\n"
    Then Ada receives 200
    And the service received from Ada the text "sku,quantity\nKB-02,5\n" as "text/csv"

  Scenario: A multipart upload arrives with its file and its fields
    When Ada uploads the file "notes.txt" containing "hello bench"
    Then Ada receives 200
    And the service received from Ada the file "notes.txt" of type "text/plain" containing "hello bench"
    And the service received from Ada the field "label" set to "bench"
