using Endgame.Runner.Execution;

namespace Endgame.Tests.Harness;

/// <summary>A memory is read by a person: its words end at a sentence or a word, never with a cut-off marker.</summary>
public sealed class MemoryTextTests
{
    [Fact]
    public void A_short_body_is_kept_whole_and_ends_as_a_sentence() =>
        Assert.Equal("Courts are booked in 40-minute slots.", Sentences.Clamp("Courts are booked\nin 40-minute slots", 1000));

    [Fact]
    public void A_long_body_ends_at_its_last_whole_sentence_that_fits()
    {
        var body = string.Join(' ', Enumerable.Range(1, 60).Select(i => $"Sentence number {i} says one plain thing."));
        var kept = Sentences.Clamp(body, 1000);
        Assert.True(kept.Length <= 1000);
        Assert.EndsWith("says one plain thing.", kept, StringComparison.Ordinal);
        Assert.DoesNotContain("cut]", kept, StringComparison.Ordinal);
    }

    [Fact]
    public void A_long_body_with_no_sentence_to_end_at_ends_at_a_word()
    {
        var body = string.Join(' ', Enumerable.Repeat("word", 400));
        var kept = Sentences.Clamp(body, 1000);
        Assert.True(kept.Length <= 1000);
        Assert.EndsWith("word…", kept, StringComparison.Ordinal);
        Assert.DoesNotContain("characters cut", kept, StringComparison.Ordinal);
    }

    [Fact]
    public void A_long_title_ends_at_a_word()
    {
        var title = Sentences.Flatten("Sent back: " + string.Join(' ', Enumerable.Repeat("deliverable", 20)), 120);
        Assert.True(title.Length <= 120);
        Assert.EndsWith("deliverable…", title, StringComparison.Ordinal);
    }
}
