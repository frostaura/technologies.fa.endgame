using Endgame.Domain.Workforce;
using Endgame.Infrastructure.Persistence.Records;
using Endgame.Infrastructure.Work;

namespace Endgame.Tests.Domain;

/// <summary>
/// An employee's memory is read by a person: served and stored without the harness's cut marker, code ticks, fences or
/// heading hashes (real-stack review 4, #63 — Theo's memory showed "[N characters cut]" and backticked file names).
/// </summary>
public sealed class MemoryReadableTests
{
    [Fact]
    public void The_cut_marker_and_its_dots_become_one_ellipsis()
    {
        var text = MemoryText.Readable("PROGRESS.md keeps accumulating truncated \"... [862 characters cut] ...\" bullets under the next heading.");
        Assert.DoesNotContain("characters cut", text, StringComparison.Ordinal);
        Assert.DoesNotContain("...", text, StringComparison.Ordinal);
        Assert.Equal("PROGRESS.md keeps accumulating truncated \" … \" bullets under the next heading.", text);
    }

    [Fact]
    public void The_placeholder_form_of_the_marker_goes_too() =>
        Assert.Equal("Before … after.", MemoryText.Readable("Before ... [N characters cut] ... after."));

    [Fact]
    public void Code_ticks_go_and_the_name_inside_stays() =>
        Assert.Equal("Update docs/app.md to mention the count.", MemoryText.Readable("Update `docs/app.md` to mention the count."));

    [Fact]
    public void A_fenced_block_is_kept_out_of_the_words() =>
        Assert.Equal("It failed with this: and then passed.", MemoryText.Readable("It failed with this:\n```\nSystem.Exception: boom\n   at X.Y()\n```\nand then passed."));

    [Fact]
    public void Heading_hashes_go_and_the_heading_stays() =>
        Assert.Equal("Rewrite it into a clean \"Verification\" section.", MemoryText.Readable("Rewrite it into a clean \"## Verification\" section."));

    [Fact]
    public void Three_dots_standing_for_a_cut_are_one_ellipsis() =>
        Assert.Equal("Sent back: The home page shows a line … loaded.", MemoryText.Readable("Sent back: The home page shows a line ... loaded."));

    [Fact]
    public void Plain_words_are_left_exactly_as_they_were() =>
        Assert.Equal("Courts are booked in 40-minute slots.", MemoryText.Readable("Courts are booked in 40-minute slots."));

    [Fact]
    public void An_entry_kept_from_before_the_rule_is_served_readable()
    {
        var row = new EmployeeMemoryRecord
        {
            Id = Guid.NewGuid(),
            EmployeeId = Guid.NewGuid(),
            Title = "Sent back: update `docs/app.md`",
            Body = "Requirement r2 ... [1203 characters cut] ... is marked met under \"## Next\".",
            Kind = MemoryKinds.Lesson,
        };
        var view = MemoryService.View(row, "frostaura");
        Assert.Equal("Sent back: update docs/app.md", view.Title);
        Assert.Equal("Requirement r2 … is marked met under \"Next\".", view.Body);
    }
}
