Feature: An actor's credentials and a call's own parameters travel together

  A client authenticates with an API key in the query and names itself in a header. A call adds its
  own query and headers: the service receives both, the actor's and the call's.

  Background:
    Given Ada is a client

  Scenario: The actor's API key and the call's query both reach the service
    When Ada reads the echo with the query "page=2"
    Then Ada receives 200
    And the service received from Ada the query parameter "api_key" set to "bench-key"
    And the service received from Ada the query parameter "page" set to "2"

  Scenario: A header of the call reaches the service beside the actor's
    When Ada reads the echo with the header "X-Correlation-Id" set to "corr-42"
    Then Ada receives 200
    And the service received from Ada the header "x-correlation-id" set to "corr-42"
    And the service received from Ada the header "x-client-name" set to "Ada"

  # The language and the time zone of an actor are sent with each of its calls (useLocale).
  Scenario: The actor's language and time zone reach the service
    Given Ada speaks "fr-FR" from "Asia/Tokyo"
    When Ada reads the echo with the header "X-Correlation-Id" set to "corr-42"
    Then Ada receives 200
    And the service received from Ada the header "accept-language" set to "fr-FR"
    And the service received from Ada the header "timezone" set to "Asia/Tokyo"

  Scenario: A header of the call replaces the actor's language
    Given Ada speaks "fr-FR" from "Asia/Tokyo"
    When Ada reads the echo with the header "accept-language" set to "de-DE"
    Then Ada receives 200
    And the service received from Ada the header "accept-language" set to "de-DE"
