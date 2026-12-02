using System.Text;

namespace VolvoSmart.Api.Auth;

/// <summary>
/// Account management from the command line, so there is no sign-up page to attack:
///   VolvoSmart.Api user add NAME      create a user, or set a new password
///   VolvoSmart.Api user remove NAME   delete a user (signs out their sessions)
///   VolvoSmart.Api user list
/// </summary>
public static class UserCli
{
    public static int Run(string[] args, string dataDirectory)
    {
        var store = new UserStore(dataDirectory);
        var command = args.ElementAtOrDefault(0);
        var name = args.ElementAtOrDefault(1);

        try
        {
            switch (command)
            {
                case "list":
                    var users = store.All();
                    if (users.Count == 0) Console.WriteLine("No users yet. Add one with: user add NAME");
                    foreach (var u in users) Console.WriteLine($"{u.Username}  (created {u.CreatedAt:yyyy-MM-dd})");
                    return 0;

                case "add" or "passwd" when name is not null:
                    if (!UserStore.IsValidUsername(name))
                    {
                        Console.Error.WriteLine("Username must be 1–32 characters: a–z, 0–9, '.', '_' or '-'.");
                        return 1;
                    }
                    var existed = store.Find(name) is not null;
                    var password = ReadPassword($"Password for {UserStore.Normalize(name)} (min {PasswordHashing.MinimumLength} characters): ");
                    if (!Console.IsInputRedirected && ReadPassword("Repeat password: ") != password)
                    {
                        Console.Error.WriteLine("The passwords do not match.");
                        return 1;
                    }
                    store.SetPassword(name, password);
                    Console.WriteLine(existed
                        ? $"Password changed for {UserStore.Normalize(name)}. Existing sessions are signed out."
                        : $"User {UserStore.Normalize(name)} created in {store.FilePath}.");
                    return 0;

                case "remove" when name is not null:
                    if (store.Remove(name))
                    {
                        Console.WriteLine($"Removed {UserStore.Normalize(name)}.");
                        return 0;
                    }
                    Console.Error.WriteLine($"No user named {UserStore.Normalize(name)}.");
                    return 1;

                default:
                    Console.Error.WriteLine("Usage: user add NAME | user passwd NAME | user remove NAME | user list");
                    return 2;
            }
        }
        catch (ArgumentException e)
        {
            Console.Error.WriteLine(e.Message);
            return 1;
        }
    }

    private static string ReadPassword(string prompt)
    {
        Console.Write(prompt);
        if (Console.IsInputRedirected) return Console.ReadLine() ?? "";

        var sb = new StringBuilder();
        while (true)
        {
            var key = Console.ReadKey(intercept: true);
            if (key.Key == ConsoleKey.Enter) break;
            if (key.Key == ConsoleKey.Backspace)
            {
                if (sb.Length > 0) sb.Length--;
                continue;
            }
            if (!char.IsControl(key.KeyChar)) sb.Append(key.KeyChar);
        }
        Console.WriteLine();
        return sb.ToString();
    }
}
