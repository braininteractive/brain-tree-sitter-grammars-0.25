// A macro whose argument is not an expression (here a type ending in `&`), used where only its
// expansion makes the code valid. Without the definition this stays an ERROR.
TEST_CASE("rejects bad input") {
  CHECK_THROWS_AS(parse(text), json::parse_error&);
}
