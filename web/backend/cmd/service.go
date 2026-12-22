package cmd

import (
	"backend/internal/cli"

	"github.com/spf13/cobra"
)

var serviceCmd = &cobra.Command{
	Use:   "service",
	Short: "Install or uninstall the systemd user services",
}

var serviceInstallCmd = &cobra.Command{
	Use:          "install",
	Short:        "Write claufice-tmux.service and claufice.service to the systemd user unit directory",
	Args:         cobra.NoArgs,
	SilenceUsage: true,
	RunE: func(cmd *cobra.Command, args []string) error {
		configFilePath, err := cmd.Flags().GetString("config")
		if err != nil {
			return err
		}
		enable, err := cmd.Flags().GetBool("enable")
		if err != nil {
			return err
		}
		dryRun, err := cmd.Flags().GetBool("dry-run")
		if err != nil {
			return err
		}
		svc, err := cli.NewService(cmd.OutOrStdout())
		if err != nil {
			return err
		}
		return svc.Install(configFilePath, cli.InstallOptions{Enable: enable, DryRun: dryRun})
	},
}

var serviceUninstallCmd = &cobra.Command{
	Use:          "uninstall",
	Short:        "Stop, disable and remove the systemd user services",
	Args:         cobra.NoArgs,
	SilenceUsage: true,
	RunE: func(cmd *cobra.Command, args []string) error {
		svc, err := cli.NewService(cmd.OutOrStdout())
		if err != nil {
			return err
		}
		return svc.Uninstall()
	},
}

func init() {
	serviceInstallCmd.Flags().StringP("config", "c", "config.yaml", "Path to the configuration file")
	serviceInstallCmd.Flags().Bool("enable", false, "Also enable and start both services now")
	serviceInstallCmd.Flags().Bool("dry-run", false, "Only print the unit files: write nothing, run nothing")
	serviceCmd.AddCommand(serviceInstallCmd, serviceUninstallCmd)
	clauficeCmd.AddCommand(serviceCmd)
}
