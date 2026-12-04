//! Let chains (edition 2024) and let-else.

use std::collections::HashMap;

#[derive(Debug)]
enum Token {
    Number(i64),
    Word(String),
    Pair(Box<Token>, Box<Token>),
}

fn biggest(a: Option<i64>, b: Option<i64>) -> Option<i64> {
    if let Some(x) = a && let Some(y) = b && x > y {
        Some(x)
    } else if let Some(y) = b && y > 0 {
        Some(y)
    } else {
        None
    }
}

fn lookup(map: &HashMap<String, Token>, key: &str) -> Option<i64> {
    while let Some(token) = map.get(key)
        && let Token::Number(n) = token
        && *n != 0
    {
        return Some(*n);
    }
    None
}

fn parse_pair(token: &Token) -> Result<(i64, i64), String> {
    let Token::Pair(left, right) = token else {
        return Err(format!("not a pair: {token:?}"));
    };
    let (Token::Number(l), Token::Number(r)) = (left.as_ref(), right.as_ref()) else {
        return Err("pair of non-numbers".to_owned());
    };
    Ok((*l, *r))
}

fn first_word(tokens: &[Token]) -> &str {
    let [Token::Word(w), ..] = tokens else { return "" };
    w
}

fn mixed(opt: Option<&str>) -> usize {
    if let Some(s) = opt
        && !s.is_empty()
        && let Ok(n) = s.parse::<usize>()
    {
        n
    } else {
        0
    }
}
