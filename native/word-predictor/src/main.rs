use std::io::{self, BufRead, Write};

use omp_predict::{prose::prose_words, Config, Method, Query};

fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Use the shipped prior without reading or writing anyone's OMP history.
    let state = tempfile::tempdir()?;
    let mut predictor = omp_predict::open(
        Method::Ngram,
        &Config {
            state_dir: state.path().into(),
            ..Config::default()
        },
    )?;
    let mut output = io::BufWriter::new(io::stdout().lock());

    for line in io::stdin().lock().lines() {
        let suffix = serde_json::from_str::<String>(&line?)
            .ok()
            .and_then(|text| {
                let word = prose_words(&text).pop()?;
                let query = if word.end == text.len() {
                    Query { before: &text[..word.start], prefix: &text[word.start..] }
                } else if text[word.end..].chars().all(|ch| ch == ' ') {
                    Query { before: &text, prefix: "" }
                } else {
                    return None;
                };
                predictor
                    .complete(&query)
                    .map(|suggestion| suggestion.suffix)
            });
        serde_json::to_writer(&mut output, &suffix)?;
        writeln!(output)?;
        output.flush()?;
    }
    Ok(())
}
