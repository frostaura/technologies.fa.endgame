using Endgame.Runner.Agents;
using Endgame.Runner.Execution;

namespace Endgame.Tests.Harness;

/// <summary>
/// What the owner reads names places, never their paths (real-stack review 5, #19 and #20): a reply read
/// "( `frostaura/community/book-club/web` )", and an approval read "Change Web: …".
/// </summary>
public sealed class PlaceNamesTests
{
    private static readonly PlaceNames Names = new([
        ("organisation", "frostaura", "FrostAura"),
        ("division", "frostaura/community", "Community"),
        ("project", "frostaura/community/book-club", "Book club"),
    ]);

    [Fact]
    public void An_app_nothing_names_reads_as_its_project_never_its_slug()
    {
        Assert.Equal("Book club", Names.Name("frostaura/community/book-club/web"));
        Assert.Equal("Dive log", Names.Name("frostaura/community/dive-log/web"));
        Assert.Equal("Community", Names.Name("frostaura/community"));
    }

    [Fact]
    public void A_path_in_a_reply_is_said_as_its_place_with_no_space_inside_the_bracket()
    {
        Assert.Equal("It lives in Community (Book club).", Names.Spoken("It lives in Community ( `frostaura/community/book-club/web` )."));
        Assert.Equal("Apps in Community sleep after 30 minutes.", Names.Spoken("Apps in frostaura/community sleep after 30 minutes."));
    }

    [Fact]
    public void Links_and_other_words_are_left_alone()
    {
        const string text = "See [Club Reading List](/apps/54016561) and read `npm test` (its tests).";
        Assert.Equal(text, Names.Spoken(text));
    }

    [Fact]
    public void An_approval_names_the_app_by_its_place_not_web()
    {
        var tool = new ChangeAppTool(null!, "frostaura/community/book-club/web", Names, ownerWords: "add a waiting list");
        var title = tool.ApprovalTitle(new System.Text.Json.Nodes.JsonObject { ["request"] = "add a waiting list" });
        Assert.StartsWith("Change Book club:", title, StringComparison.Ordinal);
        Assert.DoesNotContain("Web", title, StringComparison.Ordinal);
    }
}
