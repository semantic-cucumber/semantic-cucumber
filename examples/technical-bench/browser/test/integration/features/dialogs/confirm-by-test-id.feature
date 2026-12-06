Feature: A dialog's confirm button declared by a test id is the button of that dialog only

  The page shows two dialogs whose confirm buttons share one test id. The page declares one of them, its confirm
  written as `By.testId`: the button of that dialog is declared, the other dialog's is not.

  Scenario: An order is cancelled through the confirm button of its dialog
    Given Ada is a member
    When Ada cancels the order in its dialog
    Then the page says the order is cancelled
