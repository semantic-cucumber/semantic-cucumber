Feature: A human actor that presents nothing is measured anonymous on a reserved page

  The newcomer is declared without credentials and without a sign-in, and the service serves the archive to anyone,
  as an application whose test environment signs everyone in. The scenario passes, but proves no right of the
  newcomer, and the reserved use case is flagged as passed by an actor presenting no credentials.

  Scenario: A newcomer with no credentials reads the reserved archive
    Given Nina is a newcomer
    When Nina reads the archived notes
    Then the archive lists "First note"
