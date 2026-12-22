package cmd

import (
	"backend/internal/cli"
	"os"

	"github.com/spf13/cobra"
)

var doctorCmd = &cobra.Command{
	Use:   "doctor",
	Short: "Check that this host is ready to run claufice",
	Args:  cobra.NoArgs,
	Run: func(cmd *cobra.Command, args []string) {
		configFilePath, err := cmd.Flags().GetString("config")
		if err != nil {
			panic(err)
		}
		if !cli.NewDoctor(cmd.OutOrStdout()).Run(configFilePath) {
			os.Exit(1)
		}
	},
}

func init() {
	doctorCmd.Flags().StringP("config", "c", "config.yaml", "Path to the configuration file")
	clauficeCmd.AddCommand(doctorCmd)
}
