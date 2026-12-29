Feature: What a page writes while it is still loading is not what the gesture of its use case wrote

  The page notes it was seen once a slow call answers, after the browser said the page was there. The use case then
  stamps the page. The note is the page opening, whenever its call answers: only the stamp is the use case's. A When
  that only opens the page leaves it loading, and the first Then reads it once its call answered.

  Scenario: The note of a page still loading is not an effect of the gesture
    Given Ada is a member
    When Ada stamps the late page
    Then the tab now keeps the stamp "stamped"

  Scenario: The note of a page still loading is told apart from what the gesture left unverified
    Given Ada is a member
    When Ada stamps the late page
    Then the page says it is stamped

  Scenario: The first Then after an act that ends on an opening reads the page once it settled
    Given Ada is a member
    When Ada opens the late page
    Then the page says it was seen

  Scenario: What a gesture must not show is read once the page drew its answer
    Given Ada is a member
    When Ada stamps the late page
    Then the page tells no stamp error

  Scenario: A warning the gesture must not raise is read once the page drew its answer
    Given Ada is a member
    When Ada stamps the late page
    Then the page warns of nothing once stamped
