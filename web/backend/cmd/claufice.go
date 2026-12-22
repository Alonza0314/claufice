package cmd

import (
	"backend/config"
	"backend/internal"
	"backend/logger"
	"os"
	"os/signal"
	"syscall"

	loggergoUtil "github.com/Alonza0314/logger-go/v2/util"
	"github.com/free-ran-ue/util"
	"github.com/spf13/cobra"
)

var clauficeCmd = &cobra.Command{
	Use:   "claufice",
	Short: "Claude Office: run the web backend (see the doctor and service subcommands)",
	Args:  cobra.NoArgs,
	Run:   clauficeFunc,
}

func init() {
	clauficeCmd.Flags().StringP("config", "c", "config.yaml", "Path to the configuration file")
	if err := clauficeCmd.MarkFlagRequired("config"); err != nil {
		panic(err)
	}
}

func clauficeFunc(cmd *cobra.Command, args []string) {
	configFilePath, err := cmd.Flags().GetString("config")
	if err != nil {
		panic(err)
	}

	clauficeConfig := config.Config{}
	if err := util.LoadFromYaml(configFilePath, &clauficeConfig); err != nil {
		panic(err)
	}

	logger := logger.NewBackendLogger(loggergoUtil.LogLevelString(clauficeConfig.Logger.Level), "", true)

	backend := internal.NewBackend(&clauficeConfig, logger)
	if backend == nil {
		panic("failed to initialize the backend")
	}

	backend.Start()
	defer backend.Stop()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, os.Interrupt, syscall.SIGTERM)
	<-sigCh
}

func Execute() {
	// cobra has already printed the error
	if err := clauficeCmd.Execute(); err != nil {
		os.Exit(1)
	}
}
